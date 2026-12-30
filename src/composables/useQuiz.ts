import { computed, ref, shallowRef, watch } from 'vue'
import { attachZh, blankExample, buildClozeQuestion, buildQuestion, buildReviewQuestion } from '../api'
import { LEVELS, type Level, type Question, type QuizMode, type Status } from '../types'

export const STREAK_TO_LEVEL_UP = 5
export const WRONG_TO_LEVEL_DOWN = 2
const BANNER_MS = 2600
const PROGRESS_KEY = 'quizProgress'
const WRONG_KEY = 'wrongBank'
const WRONG_MAX = 300
const REVIEW_EVERY = 4
const REVIEW_RETRY_MS = 2 * 60 * 1000 // 答錯後至少 2 分鐘才重出
const REVIEW_NEXT_MS = 10 * 60 * 1000 // 複習答對第 1 次，10 分鐘後再確認一次
const HITS_TO_CLEAR = 2

interface WrongItem {
  word: string
  level: Level
  mode?: QuizMode
  hits: number
  misses: number
  nextAt: number
}

function loadWrongBank(): WrongItem[] {
  try {
    const raw = localStorage.getItem(WRONG_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw) as unknown
    if (!Array.isArray(arr)) return []
    return arr.filter(
      (i): i is WrongItem =>
        !!i &&
        typeof i.word === 'string' &&
        LEVELS.includes(i.level) &&
        typeof i.hits === 'number' &&
        typeof i.nextAt === 'number',
    )
  } catch {
    return []
  }
}

interface SavedProgress {
  level: Level
  streak: number
  wrongStreak: number
  answeredCount: number
}

function loadProgress(): SavedProgress {
  const fallback: SavedProgress = { level: 'A1', streak: 0, wrongStreak: 0, answeredCount: 0 }
  try {
    const raw = localStorage.getItem(PROGRESS_KEY)
    if (!raw) return fallback
    const p = JSON.parse(raw) as Partial<SavedProgress>
    const validLevel = LEVELS.includes(p.level as Level) ? (p.level as Level) : 'A1'
    const clamp = (n: unknown, max: number) =>
      typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(max, Math.floor(n))) : 0
    return {
      level: validLevel,
      streak: clamp(p.streak, STREAK_TO_LEVEL_UP - 1),
      wrongStreak: clamp(p.wrongStreak, WRONG_TO_LEVEL_DOWN - 1),
      answeredCount: clamp(p.answeredCount, 1_000_000),
    }
  } catch {
    return fallback
  }
}

export function useQuiz() {
  const saved = loadProgress()
  const level = ref<Level>(saved.level)
  const streak = ref(saved.streak)
  const status = ref<Status>('loading')
  const question = shallowRef<Question | null>(null)
  const selected = ref<string | null>(null)
  const savedMode = localStorage.getItem('quizMode')
  const initialMode: QuizMode =
    savedMode === 'zh' || savedMode === 'en' || savedMode === 'cloze'
      ? savedMode
      : localStorage.getItem('showZh') === '0'
        ? 'en'
        : 'zh'
  const mode = ref<QuizMode>(initialMode)
  const showZh = computed(() => mode.value === 'zh')
  const zhLoading = ref(false)
  const wrongStreak = ref(saved.wrongStreak)
  const banner = ref<{ from: Level; to: Level | null; down?: boolean } | null>(null)
  const errorMsg = ref('')

  const wrongBank = ref<WrongItem[]>(loadWrongBank())
  const wrongCount = computed(() => wrongBank.value.length)
  const answeredCount = ref(saved.answeredCount)
  const sessionTotal = ref(0)
  const sessionCorrect = ref(0)
  const sessionAccuracy = computed(() =>
    sessionTotal.value === 0 ? null : Math.round((sessionCorrect.value / sessionTotal.value) * 100),
  )

  const saveWrongBank = () => {
    try {
      localStorage.setItem(WRONG_KEY, JSON.stringify(wrongBank.value.slice(-WRONG_MAX)))
    } catch {
      /* ignore */
    }
  }

  function recordWrong(word: string, lv: Level, wrongMode: QuizMode) {
    const now = Date.now()
    const idx = wrongBank.value.findIndex((i) => i.word === word)
    if (idx >= 0) {
      const item = wrongBank.value[idx]
      wrongBank.value[idx] = { ...item, level: lv, mode: wrongMode, hits: 0, misses: (item.misses ?? 0) + 1, nextAt: now + REVIEW_RETRY_MS }
    } else {
      wrongBank.value.push({ word, level: lv, mode: wrongMode, hits: 0, misses: 1, nextAt: now + REVIEW_RETRY_MS })
      if (wrongBank.value.length > WRONG_MAX) wrongBank.value.shift()
    }
    saveWrongBank()
  }

  function recordCorrectReview(word: string) {
    const idx = wrongBank.value.findIndex((i) => i.word === word)
    if (idx < 0) return
    const item = wrongBank.value[idx]
    const hits = item.hits + 1
    if (hits >= HITS_TO_CLEAR) {
      wrongBank.value.splice(idx, 1)
    } else {
      wrongBank.value[idx] = { ...item, hits, nextAt: Date.now() + REVIEW_NEXT_MS }
    }
    saveWrongBank()
  }

  function tryTakeReview(): Question | null {
    if (answeredCount.value === 0 || answeredCount.value % REVIEW_EVERY !== 0) return null
    const now = Date.now()
    const due = wrongBank.value
      .filter((i) => i.nextAt <= now && i.word !== question.value?.target.word)
      .sort((a, b) => a.nextAt - b.nextAt)
    for (const item of due) {
      const q = buildReviewQuestion(item.word, item.level, showZh.value)
      if (!q) continue
      if (mode.value === 'cloze' && !q.target.example) continue
      return q
    }
    return null
  }

  /** 手動立刻複習錯題本（略過冷卻時間並切回該題作答模式） */
  function reviewNow() {
    if (wrongBank.value.length === 0) return
    const sorted = [...wrongBank.value].sort((a, b) => {
      const aOther = a.word === question.value?.target.word ? 1 : 0
      const bOther = b.word === question.value?.target.word ? 1 : 0
      if (aOther !== bOther) return aOther - bOther
      return a.nextAt - b.nextAt
    })
    for (const item of sorted) {
      const preferred: QuizMode = item.mode ?? mode.value
      const tryModes: QuizMode[] =
        preferred === 'zh' ? ['zh', 'en'] : preferred === 'en' ? ['en', 'zh'] : ['cloze', 'zh', 'en']
      for (const m of tryModes) {
        const q = buildReviewQuestion(item.word, item.level, m === 'zh')
        if (!q) continue
        if (m === 'cloze' && (!q.target.example || blankExample(q.target.example, q.target.word) === q.target.example)) {
          continue
        }
        if (mode.value !== m) {
          mode.value = m
          localStorage.setItem('quizMode', m)
          localStorage.setItem('showZh', m === 'zh' ? '1' : '0')
          buffer.clear()
          prefetch()
        }
        question.value = q
        selected.value = null
        status.value = 'answering'
        errorMsg.value = ''
        return
      }
    }
  }

  watch([level, streak, wrongStreak, answeredCount], ([lv, st, ws, ac]) => {
    try {
      localStorage.setItem(
        PROGRESS_KEY,
        JSON.stringify({ level: lv, streak: st, wrongStreak: ws, answeredCount: ac }),
      )
    } catch {
      /* ignore */
    }
  })

  const USED_KEY = 'usedTargets'
  const USED_MAX = 1500
  const used = new Set<string>(JSON.parse(localStorage.getItem(USED_KEY) ?? '[]'))
  const learnedCount = ref(used.size)
  const saveUsed = (w: string) => {
    used.delete(w)
    used.add(w)
    learnedCount.value = used.size
    try {
      localStorage.setItem(USED_KEY, JSON.stringify([...used].slice(-USED_MAX)))
    } catch {
      /* ignore */
    }
  }
  const buffer = new Map<Level, Promise<Question>>()
  let bannerTimer: ReturnType<typeof setTimeout> | undefined

  const prevLevel = (l: Level): Level | null => LEVELS[LEVELS.indexOf(l) - 1] ?? null
  const nextLevel = (l: Level): Level | null => LEVELS[LEVELS.indexOf(l) + 1] ?? null
  const isCorrect = computed(() => selected.value === question.value?.target.word)

  /* ---------- Pre-fetching ---------- */

  function start(l: Level): Promise<Question> {
    const p = (
      mode.value === 'cloze'
        ? buildClozeQuestion(l, used)
        : buildQuestion(l, used, mode.value === 'zh')
    ).then((q) => {
      // 只把題目本體記為已考過，干擾字仍可留作後續新題或干擾項
      saveUsed(q.target.word)
      return q
    })
    buffer.set(l, p)
    p.catch(() => buffer.get(l) === p && buffer.delete(l))
    return p
  }

  function prefetch() {
    const targets: Level[] = [level.value]
    const next = nextLevel(level.value)
    // 再答對 1 題就升級 → 同時預載下一級
    if (next && streak.value === STREAK_TO_LEVEL_UP - 1) targets.push(next)
    // 再錯 1 題就降級 → 同時預載下一級以下
    const prev = prevLevel(level.value)
    if (prev && wrongStreak.value === WRONG_TO_LEVEL_DOWN - 1) targets.push(prev)
    targets.forEach((l) => buffer.has(l) || void start(l))
  }

  async function take(l: Level): Promise<Question> {
    const p = buffer.get(l) ?? start(l)
    buffer.delete(l)
    try {
      return await p
    } catch {
      return await start(l).finally(() => buffer.delete(l)) // 預載失敗 → 立即重試一次
    }
  }

  /* ---------- 流程 ---------- */

  async function load() {
    status.value = 'loading'
    errorMsg.value = ''
    try {
      const reviewQ = tryTakeReview()
      const q = reviewQ ?? (await take(level.value))
      // 鎖定語言狀態：中文模式下若拿到缺翻譯的舊預載題，補抓一次
      if (showZh.value && q.choices.some((c) => !c.zh)) await attachZh(q)
      question.value = q
      selected.value = null
      status.value = 'answering'
      prefetch()
    } catch (e) {
      errorMsg.value = e instanceof Error ? e.message : '載入失敗'
      status.value = 'error'
    }
  }

  function answer(word: string) {
    const q = question.value
    if (!q || status.value !== 'answering') return
    selected.value = word
    status.value = 'answered'
    answeredCount.value++
    sessionTotal.value++

    if (word !== q.target.word) {
      recordWrong(q.target.word, q.level, mode.value)
      streak.value = 0
      if (++wrongStreak.value >= WRONG_TO_LEVEL_DOWN) levelDown()
    } else {
      sessionCorrect.value++
      recordCorrectReview(q.target.word)
      wrongStreak.value = 0
      if (++streak.value >= STREAK_TO_LEVEL_UP) levelUp()
    }
    prefetch()
  }

  function showBanner(b: NonNullable<typeof banner.value>) {
    banner.value = b
    clearTimeout(bannerTimer)
    bannerTimer = setTimeout(() => (banner.value = null), BANNER_MS)
  }

  function levelUp() {
    const from = level.value
    const to = nextLevel(from)
    if (to) level.value = to
    streak.value = 0
    showBanner({ from, to })
  }

  function levelDown() {
    wrongStreak.value = 0
    const from = level.value
    const to = prevLevel(from)
    if (!to) return // 已是 A1
    level.value = to
    showBanner({ from, to, down: true })
  }

  function next() {
    if (status.value === 'answered') void load()
  }

  async function setMode(nextMode: QuizMode) {
    if (mode.value === nextMode) return
    const prevMode = mode.value
    mode.value = nextMode
    localStorage.setItem('quizMode', nextMode)
    localStorage.setItem('showZh', nextMode === 'zh' ? '1' : '0')
    buffer.clear() // 切換模式後清掉預載佇列，避免舊模式的題目混進來

    if (
      nextMode === 'cloze' ||
      (nextMode === 'en' && (!question.value || question.value.choices.some((c) => !c.definition))) ||
      (prevMode === 'cloze' && nextMode === 'zh')
    ) {
      void load()
      return
    }

    if (nextMode === 'zh' && question.value && question.value.choices.some((c) => !c.zh)) {
      zhLoading.value = true
      await attachZh(question.value)
      question.value = { ...question.value }
      zhLoading.value = false
    }
    prefetch()
  }

  function setLevel(target: Level) {
    if (level.value === target) return
    level.value = target
    streak.value = 0
    wrongStreak.value = 0
    buffer.clear()
    void load()
  }

  function resetProgress() {
    level.value = 'A1'
    streak.value = 0
    wrongStreak.value = 0
    answeredCount.value = 0
    sessionTotal.value = 0
    sessionCorrect.value = 0
    used.clear()
    learnedCount.value = 0
    wrongBank.value = []
    buffer.clear()
    try {
      localStorage.removeItem(USED_KEY)
      localStorage.removeItem(WRONG_KEY)
      localStorage.removeItem(PROGRESS_KEY)
    } catch {
      /* ignore */
    }
    void load()
  }

  return {
    level, streak, status, question, selected, mode, showZh, zhLoading, banner, errorMsg, isCorrect, wrongCount,
    answeredCount, learnedCount, sessionAccuracy,
    load, answer, next, setMode, setLevel, resetProgress, reviewNow,
  }
}
