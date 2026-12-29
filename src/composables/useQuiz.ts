import { computed, ref, shallowRef } from 'vue'
import { attachZh, buildQuestion } from '../api'
import { LEVELS, type Level, type Question, type Status } from '../types'

export const STREAK_TO_LEVEL_UP = 5
export const WRONG_TO_LEVEL_DOWN = 2
const BANNER_MS = 2600

export function useQuiz() {
  const level = ref<Level>('A1')
  const streak = ref(0)
  const status = ref<Status>('loading')
  const question = shallowRef<Question | null>(null)
  const selected = ref<string | null>(null)
  const showZh = ref(localStorage.getItem('showZh') !== '0')
  const zhLoading = ref(false)
  const wrongStreak = ref(0)
  const banner = ref<{ from: Level; to: Level | null; down?: boolean } | null>(null)
  const errorMsg = ref('')

  const used = new Set<string>()
  const buffer = new Map<Level, Promise<Question>>()
  let bannerTimer: ReturnType<typeof setTimeout> | undefined

  const prevLevel = (l: Level): Level | null => LEVELS[LEVELS.indexOf(l) - 1] ?? null
  const nextLevel = (l: Level): Level | null => LEVELS[LEVELS.indexOf(l) + 1] ?? null
  const isCorrect = computed(() => selected.value === question.value?.target.word)

  /* ---------- Pre-fetching ---------- */

  function start(l: Level): Promise<Question> {
    const p = buildQuestion(l, used, showZh.value).then((q) => {
      q.choices.forEach((c) => used.add(c.word))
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
      const q = await take(level.value)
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

    if (word !== q.target.word) {
      streak.value = 0
      if (++wrongStreak.value >= WRONG_TO_LEVEL_DOWN) levelDown()
    } else {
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

  async function toggleZh() {
    showZh.value = !showZh.value
    localStorage.setItem('showZh', showZh.value ? '1' : '0')
    buffer.clear() // 切換模式後清掉預載佇列，避免舊模式的題目混進來
    if (showZh.value && question.value) {
      zhLoading.value = true
      await attachZh(question.value)
      question.value = { ...question.value } // shallowRef 觸發更新
      zhLoading.value = false
    }
    prefetch()
  }

  return {
    level, streak, status, question, selected, showZh, zhLoading, banner, errorMsg, isCorrect,
    load, answer, next, toggleZh,
  }
}
