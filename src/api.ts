import type { Level, Question, WordEntry } from './types'

/* ---------- 基礎工具 ---------- */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class HttpError extends Error {
  constructor(public status: number) {
    super(`HTTP ${status}`)
  }
}

async function fetchJson<T>(url: string, timeout = 8000): Promise<T> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeout)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) throw new HttpError(res.status)
    return (await res.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

export async function retry<T>(fn: () => Promise<T>, times = 3, delay = 600): Promise<T> {
  // 4xx（如 404 查無此字）重試也沒用，直接丟出
  let lastErr: unknown
  for (let i = 0; i < times; i++) {
    try {
      return await fn()
    } catch (e) {
      lastErr = e
      if (e instanceof HttpError && e.status >= 400 && e.status < 500 && e.status !== 429) throw e
      if (i < times - 1) await sleep(delay * (i + 1))
    }
  }
  throw lastErr
}

const shuffle = <T>(arr: T[]): T[] => {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 快取 Promise；失敗時自動清除，下次可重試 */
function memo<K, V>(fn: (k: K) => Promise<V>) {
  const cache = new Map<K, Promise<V>>()
  return (k: K) => {
    let p = cache.get(k)
    if (!p) {
      p = fn(k)
      cache.set(k, p)
      p.catch(() => cache.delete(k))
    }
    return p
  }
}

/* ---------- localStorage 持久化快取 ---------- */

function createStore<T>(key: string, max: number) {
  let map = new Map<string, T>()
  try {
    const raw = localStorage.getItem(key)
    if (raw) map = new Map(Object.entries(JSON.parse(raw) as Record<string, T>))
  } catch {
    map = new Map()
  }
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  const flush = () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        if (map.size > max) {
          const entries = [...map.entries()].slice(-max)
          map = new Map(entries)
        }
        localStorage.setItem(key, JSON.stringify(Object.fromEntries(map)))
      } catch {
        // localStorage 滿了就清一半最舊的
        const entries = [...map.entries()].slice(-Math.floor(max / 2))
        map = new Map(entries)
      }
    }, 300)
  }
  return {
    get: (k: string) => map.get(k),
    has: (k: string) => map.has(k),
    set: (k: string, v: T) => {
      map.delete(k)
      map.set(k, v)
      flush()
    },
    keys: () => [...map.keys()],
    values: () => [...map.values()],
    size: () => map.size,
  }
}

const dictStore = createStore<WordEntry>('dictCache', 2500)
const zhStore = createStore<string | null>('zhCache', 3000)
const levelWords = new Map<Level, Set<string>>()

// 啟動時從 dictCache 重建簡易等級索引（若有記 level）
const wordLevelStore = createStore<Level>('wordLevel', 3000)
for (const w of wordLevelStore.keys()) {
  const lv = wordLevelStore.get(w)
  if (!lv) continue
  let s = levelWords.get(lv)
  if (!s) levelWords.set(lv, (s = new Set()))
  s.add(w)
}
const tagWordLevel = (w: string, lv: Level) => {
  wordLevelStore.set(w, lv)
  let s = levelWords.get(lv)
  if (!s) levelWords.set(lv, (s = new Set()))
  s.add(w)
}

/* ---------- 本地 CEFR 繁中單字庫 (/cefr-zh.json) ---------- */

type LocalBankRow = [word: string, level: Level, pos: string, zh: string, example?: string]
const localEntries = new Map<string, WordEntry>()
const localByLevel = new Map<Level, WordEntry[]>()
let localBankPromise: Promise<void> | null = null

function loadLocalBank(): Promise<void> {
  if (!localBankPromise) {
    localBankPromise = fetch('/cefr-zh.json')
      .then((r) => (r.ok ? (r.json() as Promise<LocalBankRow[]>) : []))
      .then((rows) => {
        for (const [word, lv, pos, zh, example] of rows) {
          const entry: WordEntry = { word, pos, zh, example, definition: '' }
          localEntries.set(word, entry)
          let list = localByLevel.get(lv)
          if (!list) localByLevel.set(lv, (list = []))
          list.push(entry)
        }
      })
      .catch(() => {
        localBankPromise = null // 失敗不鎖死，下次可重試
      })
  }
  return localBankPromise
}

/** 合併本地繁中資料與 Dictionary API 快取（音標／音檔／英文定義） */
function hydrateLocal(e: WordEntry): WordEntry {
  const dict = dictStore.get(e.word)
  if (!dict) return { ...e }
  return {
    ...dict,
    zh: e.zh ?? zhStore.get(e.word) ?? undefined,
    example: dict.example ?? e.example,
  }
}

function getKnownZh(word: string): string | undefined {
  return localEntries.get(word)?.zh ?? zhStore.get(word) ?? undefined
}

function buildFromLocalBank(level: Level, used: Set<string>): Question | null {
  const list = localByLevel.get(level)
  if (!list || list.length < 4) return null
  const fresh = list.filter((e) => !used.has(e.word))
  if (fresh.length < 1) return null
  const target = fresh[Math.floor(Math.random() * fresh.length)]
  const seenZh = new Set<string>(target.zh ? [target.zh] : [])
  const rest: WordEntry[] = []
  for (const e of shuffle(list)) {
    if (e.word === target.word || !e.zh || seenZh.has(e.zh)) continue
    seenZh.add(e.zh)
    rest.push(e)
  }
  if (rest.length < 3) return null
  const distractors = [
    ...shuffle(rest.filter((e) => e.pos === target.pos)),
    ...shuffle(rest.filter((e) => e.pos !== target.pos)),
  ].slice(0, 3)
  return {
    level,
    target: hydrateLocal(target),
    choices: shuffle([hydrateLocal(target), ...distractors.map(hydrateLocal)]),
  }
}

/* ---------- 難度設定 (Datamuse 字頻：每百萬字出現次數) ---------- */

interface Band {
  min: number
  max: number
  prefixLen: 1 | 2
  maxLen: number
}

const BANDS: Record<Level, Band> = {
  A1: { min: 200, max: 1500, prefixLen: 1, maxLen: 5 },
  A2: { min: 60, max: 200, prefixLen: 1, maxLen: 5 },
  B1: { min: 20, max: 60, prefixLen: 1, maxLen: 7 },
  B2: { min: 6, max: 20, prefixLen: 1, maxLen: 7 },
  C1: { min: 2, max: 6, prefixLen: 2, maxLen: 7 },
  C2: { min: 0.4, max: 2, prefixLen: 2, maxLen: 7 },
}

/* ---------- Datamuse ---------- */

interface DatamuseItem {
  word: string
  tags?: string[]
}
interface Candidate {
  word: string
  freq: number
}

/** 功能詞：字典 API 幾乎都查無資料（會造成一堆 404），直接排除 */
const STOPWORDS = new Set(
  `the and for are but not you all any can had her was one our out has him his how its may who did get let put say she too use yet via per nor off own now new old see way day man men yes than that this with from they them then there these those their what when where which while will would your have been were been into onto over under about above after again also because before being below between both could does done down during each either else ever every few further here hers himself itself just like made make many more most much must myself never only other ours ourselves same shall should since some such themselves though through thus till until upon very whom whose within without yourself yours unless whether whereas whenever whatever whoever however therefore although among around against along across almost already always another anyone anything anyway are aren isn wasn don didn doesn won wouldn couldn shouldn hasn haven hadn mustn`.split(
    /\s+/,
  ),
)

const ALPHA = 'abcdefghijklmnopqrstuvwxyz'
const randLetter = () => ALPHA[Math.floor(Math.random() * ALPHA.length)]

const searchPrefix = memo(async (prefix: string): Promise<Candidate[]> => {
  const items = await retry(() =>
    fetchJson<DatamuseItem[]>(`https://api.datamuse.com/words?sp=${encodeURIComponent(prefix)}&md=fp&max=1000`),
  )
  return items
    .filter((i) => !i.tags?.includes('prop')) // 專有名詞
    .map((i) => ({
      word: i.word,
      freq: parseFloat(i.tags?.find((t) => t.startsWith('f:'))?.slice(2) ?? ''),
    }))
    .filter((c) => /^[a-z]{3,12}$/.test(c.word) && Number.isFinite(c.freq) && !STOPWORDS.has(c.word))
})

/* ---------- Dictionary API ---------- */

interface DictResponse {
  word: string
  phonetic?: string
  phonetics?: { text?: string; audio?: string }[]
  meanings: {
    partOfSpeech: string
    definitions: { definition: string; example?: string }[]
  }[]
}

/** 查無資料回傳 null；網路錯誤才 throw（外層 memo 會清快取） */
/** 查無此字的黑名單，存 localStorage，之後不再發請求（避免 console 一直出現 404） */
const MISS_KEY = 'dictMiss'
const misses = new Set<string>(JSON.parse(localStorage.getItem(MISS_KEY) ?? '[]'))
const saveMiss = (w: string) => {
  misses.add(w)
  localStorage.setItem(MISS_KEY, JSON.stringify([...misses].slice(-3000)))
}

const lookup = memo(async (word: string): Promise<WordEntry | null> => {
  if (misses.has(word)) return null
  const cached = dictStore.get(word)
  if (cached) return cached
  const data = await retry(
    () => fetchJson<DictResponse[]>(`https://api.dictionaryapi.dev/api/v2/entries/en/${word}`),
    2,
    500,
  ).catch((e) => {
    if (e instanceof HttpError && e.status === 404) {
      saveMiss(word)
      return [] as DictResponse[]
    }
    throw e // 暫時性錯誤：丟出去，memo 不會快取失敗
  })
  const meaning = data.flatMap((d) => d.meanings).find((m) => m.definitions[0]?.definition)
  if (!meaning) {
    saveMiss(word)
    return null
  }
  const def = meaning.definitions[0].definition
  const example = data
    .flatMap((d) => d.meanings)
    .flatMap((m) => m.definitions)
    .find((d) => d.example)?.example
  const phonetics = data.flatMap((d) => d.phonetics ?? [])
  const entry: WordEntry = {
    word,
    pos: meaning.partOfSpeech,
    definition: def,
    example,
    audio: phonetics.find((p) => p.audio)?.audio?.replace(/^\/\//, 'https://'),
    phonetic: phonetics.find((p) => p.text)?.text ?? data[0]?.phonetic,
  }
  dictStore.set(word, entry)
  return entry
})

/* ---------- MyMemory 翻譯 (繁中) + 熔斷保護 ---------- */

const ZH_BLOCK_KEY = 'zhBlockedUntil'
let zhBlockedUntil = Number(localStorage.getItem(ZH_BLOCK_KEY) ?? 0)
const isZhBlocked = () => Date.now() < zhBlockedUntil
const blockZh = (ms: number) => {
  zhBlockedUntil = Date.now() + ms
  try {
    localStorage.setItem(ZH_BLOCK_KEY, String(zhBlockedUntil))
  } catch {
    /* ignore */
  }
}

const MYMEMORY_EMAIL = (import.meta.env.VITE_MYMEMORY_EMAIL ?? '').trim()

export const translate = memo(async (word: string): Promise<string | null> => {
  if (zhStore.has(word)) return zhStore.get(word) ?? null
  if (isZhBlocked()) throw new Error('MyMemory temporarily blocked')
  const deParam = MYMEMORY_EMAIL ? `&de=${encodeURIComponent(MYMEMORY_EMAIL)}` : ''
  const r = await retry(
    () =>
      fetchJson<{
        responseStatus: number | string
        quotaFinished?: boolean
        responseData: { translatedText: string }
      }>(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(word)}&langpair=en|zh-TW${deParam}`,
      ),
    1,
    500,
  ).catch((e) => {
    if (e instanceof HttpError && e.status === 429) blockZh(10 * 60 * 1000)
    throw e
  })
  if (r.quotaFinished || Number(r.responseStatus) === 429) {
    blockZh(30 * 60 * 1000) // 額度用完，冷卻 30 分鐘，期間只吃本地快取
    throw new Error('MyMemory quota finished')
  }
  const text = r.responseData?.translatedText?.trim()
  if (Number(r.responseStatus) !== 200) throw new Error(`MyMemory ${r.responseStatus}`) // 額度/限流：不快取
  if (!text || /MYMEMORY|WARNING/i.test(text) || !/[\u4e00-\u9fff]/.test(text)) {
    zhStore.set(word, null)
    return null
  }
  zhStore.set(word, text)
  return text
})

/** 替所有選項補上繁中翻譯（先吃快取；失敗或熔斷則保持 undefined → UI 退回英文解釋） */
export async function attachZh(q: Question): Promise<void> {
  await Promise.all(
    q.choices.map(async (c) => {
      if (c.zh) return
      const cached = zhStore.get(c.word)
      if (cached) {
        c.zh = cached
        return
      }
      if (isZhBlocked() || zhStore.has(c.word)) return
      c.zh = (await translate(c.word).catch(() => null)) ?? undefined
    }),
  )
}

/* ---------- 出題 ---------- */

/**
 * Datamuse 的 sp 查詢上限 1000 筆且不依字頻排序，
 * 所以常用字級別用「首字母 + 固定長度」(如 b???) 縮小範圍，才能完整撈到常用字。
 */
const randomPattern = (len: 1 | 2, maxLen = 7) => {
  if (len === 2) return `${randLetter()}${'aeioustrhlnbcdmp'[Math.floor(Math.random() * 16)]}*`
  const n = 3 + Math.floor(Math.random() * (maxLen - 2))
  return randLetter() + '?'.repeat(n - 1)
}

/** 每個難度在記憶體保留候選字池，避免每出一題就重複打 Datamuse */
const candidatePools = new Map<Level, Candidate[]>()

async function getPool(level: Level, used: Set<string>): Promise<Candidate[]> {
  const band = BANDS[level]
  let cached = candidatePools.get(level) ?? []
  const usable = () => cached.filter((c) => !used.has(c.word) && !misses.has(c.word))
  if (usable().length >= 12) return usable()

  // 一次補 2 個隨機 pattern（原本 6 個），省 Datamuse 請求
  const lists = await Promise.all(
    [0, 1].map(() => searchPrefix(randomPattern(band.prefixLen, band.maxLen)).catch(() => [])),
  )
  const seen = new Set(cached.map((c) => c.word))
  for (const c of lists.flat()) {
    if (c.freq >= band.min && c.freq < band.max && !seen.has(c.word)) {
      seen.add(c.word)
      cached.push(c)
      tagWordLevel(c.word, level)
    }
  }
  candidatePools.set(level, cached)
  return usable()
}

function makeQuestion(level: Level, entries: WordEntry[]): Question {
  const target = entries[Math.floor(Math.random() * entries.length)]
  const rest = entries.filter((e) => e !== target)
  const distractors = [
    ...shuffle(rest.filter((e) => e.pos === target.pos)),
    ...shuffle(rest.filter((e) => e.pos !== target.pos)),
  ].slice(0, 3)
  return { level, target, choices: shuffle([target, ...distractors]) }
}

/** 優先直接從本地快取組題（0 API 請求）：target 必須未考過，干擾項可沿用快取字 */
function buildFromCache(level: Level, used: Set<string>, requireZh: boolean): Question | null {
  const words = [...(levelWords.get(level) ?? [])]
  const targets: WordEntry[] = []
  const pool: WordEntry[] = []
  const seenZh = new Set<string>()

  for (const w of shuffle(words)) {
    const entry = dictStore.get(w)
    if (!entry || entry.definition.length >= 160) continue
    const zh = zhStore.get(w) ?? undefined
    if (requireZh && (!zh || seenZh.has(zh))) continue
    if (requireZh && zh) seenZh.add(zh)
    const item = { ...entry, zh }
    pool.push(item)
    if (!used.has(w)) targets.push(item)
    if (targets.length >= 1 && pool.length >= 12) break
  }

  if (targets.length < 1 || pool.length < 4) return null
  const target = targets[Math.floor(Math.random() * targets.length)]
  const rest = pool.filter((e) => e.word !== target.word)
  const distractors = [
    ...shuffle(rest.filter((e) => e.pos === target.pos)),
    ...shuffle(rest.filter((e) => e.pos !== target.pos)),
  ].slice(0, 3)
  if (distractors.length < 3) return null
  return { level, target, choices: shuffle([target, ...distractors]) }
}

/** 離線或 API 額度全爆時的保底：回收本地快取裡已出過的字 */
function buildFallbackFromCache(level: Level, requireZh: boolean): Question | null {
  const levelList = [...(levelWords.get(level) ?? [])]
  const sources = levelList.length >= 4 ? [levelList, dictStore.keys()] : [dictStore.keys()]
  for (const source of sources) {
    const valid: WordEntry[] = []
    const seenZh = new Set<string>()
    for (const w of shuffle(source)) {
      const entry = dictStore.get(w)
      if (!entry || entry.definition.length >= 160) continue
      const zh = zhStore.get(w) ?? undefined
      if (requireZh) {
        if (!zh || seenZh.has(zh)) continue
        seenZh.add(zh)
      }
      valid.push({ ...entry, zh })
      if (valid.length >= 12) break
    }
    if (valid.length >= 4) return makeQuestion(level, valid)
  }
  return null
}

async function tryBuild(level: Level, used: Set<string>, requireZh: boolean): Promise<Question | null> {
  // 1. 先嘗試 0 請求本地組題
  const cachedQ = buildFromCache(level, used, requireZh)
  if (cachedQ) return cachedQ

  // 2. 不夠才查候選池
  const pool = await getPool(level, used)
  if (pool.length < 4) return null

  // 均勻打亂未考過的候選字，避免永遠優先重抽已快取的那批字
  const shuffled = shuffle(pool)
  const entries: WordEntry[] = []
  for (let i = 0; i < shuffled.length && entries.length < 5 && i < 12; i += 4) {
    const got = await Promise.all(shuffled.slice(i, i + 4).map((c) => lookup(c.word).catch(() => null)))
    for (const e of got) {
      if (e && e.definition.length < 160) {
        tagWordLevel(e.word, level)
        const zh = zhStore.get(e.word) ?? undefined
        entries.push({ ...e, zh })
      }
    }
  }
  if (entries.length < 4) return null

  const q = makeQuestion(level, entries)
  if (requireZh) {
    if (isZhBlocked()) return null
    await attachZh(q)
    // 中文模式：4 個選項都要有翻譯且互不重複，否則換一組
    const zhs = q.choices.map((c) => c.zh)
    if (zhs.some((z) => !z) || new Set(zhs).size < 4) return null
  }
  return q
}

/** 對外：取得一題，內含省額度快取、熔斷與重試；全部失敗才 throw */
export async function buildQuestion(
  level: Level,
  used: Set<string>,
  requireZh = false,
): Promise<Question> {
  // 中文模式優先使用本地 CEFR 繁中單字庫（0 額度、100% 精準繁中、完全離線可用）
  await loadLocalBank()
  if (requireZh) {
    const localQ = buildFromLocalBank(level, used)
    if (localQ) return localQ
  }

  // 先嘗試 0 請求本地快取（鎖定語言模式，即使 MyMemory 熔斷，有快取的中文題照出）
  const cachedQ = buildFromCache(level, used, requireZh)
  if (cachedQ) return cachedQ

  // 中文模式下鎖定 requireZh=true，不中途偷切成英文
  const maxAttempts = requireZh && isZhBlocked() ? 0 : 8
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (requireZh && isZhBlocked()) break
    const q = await tryBuild(level, used, requireZh).catch(() => null)
    if (q) return q
    await sleep(150)
  }

  // 保底：優先回收同語言本地快取（中文模式絕不隨便變英文）
  if (requireZh) {
    const fbZh = buildFallbackFromCache(level, true) ?? buildFromLocalBank(level, new Set())
    if (fbZh) return fbZh
    // 只有本地完全沒有 ≥4 個中文快取字（例如全新環境＋斷網/額度全爆）才退英文
    const fbEn = (await tryBuild(level, used, false).catch(() => null)) ?? buildFallbackFromCache(level, false)
    if (fbEn) return fbEn
  } else {
    const fbEn = buildFallbackFromCache(level, false)
    if (fbEn) return fbEn
  }
  throw new Error('無法取得題目，請檢查網路後重試')
}

/** 錯題複習組題：0 API 請求，目標字與 3 個干擾項優先取自本地單字庫與快取 */
export function buildReviewQuestion(
  word: string,
  level: Level,
  requireZh: boolean,
): Question | null {
  const local = localEntries.get(word)
  const dict = dictStore.get(word)
  const targetZh = getKnownZh(word)
  if (requireZh && !targetZh) return null
  if (!requireZh && (!dict || dict.definition.length >= 160)) return null
  if (!local && !dict) return null

  const target: WordEntry = local
    ? hydrateLocal(local)
    : { ...dict!, zh: targetZh }

  const seenZh = new Set<string>(targetZh ? [targetZh] : [])
  const pool: WordEntry[] = []

  const candidates: string[] = [
    ...(requireZh ? (localByLevel.get(level) ?? []).map((e) => e.word) : []),
    ...[...(levelWords.get(level) ?? [])],
    ...(requireZh ? [...localEntries.keys()] : []),
    ...dictStore.keys(),
  ]

  for (const w of shuffle([...new Set(candidates)])) {
    if (w === word || pool.some((e) => e.word === w)) continue
    const l = localEntries.get(w)
    const d = dictStore.get(w)
    const zh = getKnownZh(w)
    if (requireZh) {
      if (!zh || seenZh.has(zh)) continue
      seenZh.add(zh)
      pool.push(l ? hydrateLocal(l) : { ...d!, zh })
    } else {
      if (!d || d.definition.length >= 160) continue
      pool.push({ ...d, zh })
    }
    if (pool.length >= 12) break
  }

  if (pool.length < 3) return null
  const distractors = [
    ...shuffle(pool.filter((e) => e.pos === target.pos)),
    ...shuffle(pool.filter((e) => e.pos !== target.pos)),
  ].slice(0, 3)
  return { level, target, choices: shuffle([target, ...distractors]), isReview: true }
}

/** 克漏字組題：優先從本地 TOEIC 字庫出題（保證有例句、同詞性干擾項），再退本地快取 */
export async function buildClozeQuestion(level: Level, used: Set<string>): Promise<Question> {
  await loadLocalBank()
  const localList = localByLevel.get(level) ?? []
  const pickCloze = (items: WordEntry[], allowUsed: boolean): Question | null => {
    const valid = items.filter((e) => e.example && blankExample(e.example, e.word) !== e.example)
    const fresh = allowUsed ? valid : valid.filter((e) => !used.has(e.word))
    if (fresh.length < 1) return null
    const target = fresh[Math.floor(Math.random() * fresh.length)]
    const rest = items.filter((e) => e.word !== target.word)
    if (rest.length < 3) return null
    const distractors = [
      ...shuffle(rest.filter((e) => e.pos === target.pos)),
      ...shuffle(rest.filter((e) => e.pos !== target.pos)),
    ].slice(0, 3)
    const hTarget = hydrateLocal(target)
    return {
      level,
      target: hTarget,
      choices: shuffle([hTarget, ...distractors.map(hydrateLocal)]),
    }
  }

  // 1. 本地 TOEIC 單字庫（未考過）
  const q1 = pickCloze(localList, false)
  if (q1) return q1

  // 2. dictCache 中有例句的同等級字（未考過）
  const cachedLevel = [...(levelWords.get(level) ?? [])]
    .map((w) => dictStore.get(w))
    .filter((e): e is WordEntry => !!e && !!e.example)
    .map((e) => ({ ...e, zh: getKnownZh(e.word) }))
  const q2 = pickCloze(cachedLevel, false)
  if (q2) return q2

  // 3. 本地 TOEIC 單字庫循環（確保 0 延遲、一定有高質感克漏字例句）
  const q3 = pickCloze(localList, true)
  if (q3) return q3

  // 4. 最後保底：用一般出題
  return await buildQuestion(level, used, true)
}

/** 克漏字挖空：將例句中的目標字替換成 ______ */
export const blankExample = (example: string, word: string) =>
  example.replace(new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), '________')

/** 英英解釋中遮蔽單字本身，避免洩題 */
export const maskWord = (def: string, word: string) =>
  def.replace(new RegExp(`\\b${word.slice(0, Math.max(3, word.length - 2))}\\w*`, 'gi'), '____')
