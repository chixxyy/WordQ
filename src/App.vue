<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { blankExample, maskWord } from './api'
import LevelUpBanner from './components/LevelUpBanner.vue'
import OptionButton from './components/OptionButton.vue'
import { STREAK_TO_LEVEL_UP, useQuiz } from './composables/useQuiz'
import { useSpeech } from './composables/useSpeech'
import { useTheme } from './composables/useTheme'
import { LEVELS, type Level, type QuizMode } from './types'

const quiz = useQuiz()
const {
  level, streak, status, question, selected, mode, showZh, zhLoading, banner, errorMsg, wrongCount,
  answeredCount, learnedCount, sessionAccuracy,
} = quiz
const { speak, speaking } = useSpeech()
const theme = useTheme()

const levelMenuOpen = ref(false)
const confirmReset = ref(false)
const levelMenuRef = ref<HTMLElement | null>(null)

const AUTO_NEXT_MS = 280
const mobileQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)') : null
const isMobile = ref(mobileQuery?.matches ?? false)
let autoNextTimer: ReturnType<typeof setTimeout> | undefined

function onMobileChange(e: MediaQueryListEvent) {
  isMobile.value = e.matches
}

function onPick(word: string) {
  const answeredQ = question.value
  quiz.answer(word)
  if (isMobile.value && quiz.isCorrect.value) {
    clearTimeout(autoNextTimer)
    autoNextTimer = setTimeout(() => {
      if (question.value === answeredQ && status.value === 'answered') {
        quiz.next()
      }
    }, AUTO_NEXT_MS)
  }
}

function closeLevelMenu() {
  levelMenuOpen.value = false
  confirmReset.value = false
}

function pickLevel(lv: Level) {
  closeLevelMenu()
  quiz.setLevel(lv)
}

function onResetClick() {
  if (!confirmReset.value) {
    confirmReset.value = true
    return
  }
  closeLevelMenu()
  quiz.resetProgress()
}

function onDocClick(e: MouseEvent) {
  if (levelMenuOpen.value && levelMenuRef.value && !levelMenuRef.value.contains(e.target as Node)) {
    closeLevelMenu()
  }
}

const MODES: { id: QuizMode; label: string }[] = [
  { id: 'zh', label: '中文' },
  { id: 'en', label: '英文' },
  { id: 'cloze', label: '克漏字' },
]

const optionText = (c: NonNullable<typeof question.value>['choices'][number]) => {
  if (mode.value === 'cloze') return c.word
  if (showZh.value && c.zh) return c.zh
  return maskWord(c.definition, c.word)
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && levelMenuOpen.value) {
    closeLevelMenu()
  } else if (e.key === 'Enter' && status.value === 'answered') {
    e.preventDefault()
    quiz.next()
  } else if (status.value === 'answering' && /^[1-4]$/.test(e.key) && question.value) {
    quiz.answer(question.value.choices[Number(e.key) - 1].word)
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('click', onDocClick)
  mobileQuery?.addEventListener('change', onMobileChange)
  void quiz.load()
})
onBeforeUnmount(() => {
  clearTimeout(autoNextTimer)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('click', onDocClick)
  mobileQuery?.removeEventListener('change', onMobileChange)
})
</script>

<template>
  <LevelUpBanner :banner="banner" />

  <div class="flex min-h-[100dvh] w-full flex-col [@media(display-mode:standalone)]:h-[100dvh] [@media(display-mode:standalone)]:overflow-hidden sm:h-auto sm:overflow-visible">
    <!-- Header -->
    <header
      class="relative z-30 shrink-0 border-b border-slate-200/80 bg-white/85 px-3 pb-2.5 pt-[max(0.625rem,calc(env(safe-area-inset-top,0px)+0.375rem))] backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/85 sm:border-b-0 sm:bg-transparent sm:px-4 sm:pb-0 sm:pt-10 sm:backdrop-blur-none dark:sm:bg-transparent"
    >
      <div class="mx-auto flex max-w-xl items-center justify-between gap-1.5 sm:gap-2">
      <div class="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <div ref="levelMenuRef" class="relative shrink-0">
          <button
            type="button"
            class="flex items-center gap-1 whitespace-nowrap rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-extrabold tracking-wide text-white shadow transition hover:bg-indigo-500 active:scale-95 sm:px-3 sm:text-sm"
            aria-label="選擇難度或重置進度"
            @click="levelMenuOpen = !levelMenuOpen; confirmReset = false"
          >
            <span>Level: {{ level }}</span>
            <span class="text-[10px] opacity-80">▾</span>
          </button>
          <div
            v-if="levelMenuOpen"
            class="absolute left-0 top-full z-40 mt-2 w-48 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div class="grid grid-cols-3 gap-1">
              <button
                v-for="lv in LEVELS"
                :key="lv"
                type="button"
                class="rounded-lg py-1.5 text-xs font-bold transition"
                :class="
                  lv === level
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-indigo-100 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-indigo-500/20'
                "
                @click="pickLevel(lv)"
              >
                {{ lv }}
              </button>
            </div>
            <div class="my-2 border-t border-slate-200 dark:border-slate-800" />
            <button
              type="button"
              class="w-full rounded-lg px-2 py-1.5 text-xs font-semibold transition"
              :class="
                confirmReset
                  ? 'bg-rose-600 text-white hover:bg-rose-500'
                  : 'text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10'
              "
              @click="onResetClick"
            >
              {{ confirmReset ? '確定重置進度與錯題？' : '重置進度' }}
            </button>
          </div>
        </div>
        <button
          v-if="wrongCount > 0"
          type="button"
          class="shrink-0 whitespace-nowrap rounded-lg bg-amber-100 px-2 py-1 text-xs font-bold text-amber-700 transition hover:bg-amber-200 active:scale-95 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25 sm:px-2.5"
          title="立刻複習錯題"
          @click="quiz.reviewNow"
        >
          錯題 {{ wrongCount }}
        </button>
      </div>
      <div class="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <div
          class="flex rounded-lg border border-slate-300 bg-slate-200/60 p-0.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800/80"
        >
          <button
            v-for="m in MODES"
            :key="m.id"
            type="button"
            class="whitespace-nowrap rounded-md px-2 py-1 transition sm:px-2.5"
            :class="
              mode === m.id
                ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="quiz.setMode(m.id)"
          >
            {{ m.label }}<span v-if="zhLoading && m.id === 'zh'" class="ml-0.5 animate-pulse">…</span>
          </button>
        </div>
        <button
          type="button"
          class="shrink-0 rounded-lg border border-slate-300 px-2 py-1 text-sm transition hover:bg-white dark:border-slate-700 dark:hover:bg-slate-800 sm:px-2.5 sm:py-1.5"
          :aria-label="'切換主題'"
          @click="theme.toggle"
        >
          {{ theme.dark.value ? '☀️' : '🌙' }}
        </button>
      </div>
      </div>
    </header>

    <main
      class="mx-auto flex w-full max-w-xl flex-1 flex-col justify-between gap-3 px-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] pt-3 [@media(display-mode:standalone)]:min-h-0 [@media(display-mode:standalone)]:overflow-hidden sm:flex-initial sm:justify-start sm:gap-4 sm:overflow-visible sm:px-4 sm:pb-10 sm:pt-4"
    >
      <!-- Streak -->
      <section class="shrink-0">
        <div class="mb-1.5 flex justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
          <span>連勝進度</span>
          <span>連對 {{ streak }} / {{ STREAK_TO_LEVEL_UP }}</span>
        </div>
        <div class="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            class="h-full rounded-full bg-gradient-to-r from-indigo-500 to-fuchsia-500 transition-all duration-500"
            :style="{ width: `${(streak / STREAK_TO_LEVEL_UP) * 100}%` }"
          />
        </div>
      </section>

    <!-- Card -->
    <section
      class="my-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-200/60 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none [@media(display-mode:standalone)]:min-h-0 [@media(display-mode:standalone)]:max-h-full [@media(display-mode:standalone)]:overflow-y-auto sm:my-0 sm:max-h-none sm:overflow-visible sm:rounded-3xl sm:p-8"
    >
      <!-- Loading -->
      <div v-if="status === 'loading'" class="space-y-4" aria-busy="true">
        <div class="mx-auto h-10 w-40 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div v-for="i in 4" :key="i" class="h-14 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />
        <p class="text-center text-xs text-slate-400">出題中…</p>
      </div>

      <!-- Error -->
      <div v-else-if="status === 'error'" class="py-8 text-center">
        <p class="mb-4 text-sm text-rose-500">{{ errorMsg }}</p>
        <button
          type="button"
          class="rounded-xl bg-indigo-600 px-5 py-2.5 font-semibold text-white hover:bg-indigo-500"
          @click="quiz.load"
        >
          重試
        </button>
      </div>

      <!-- Question -->
      <template v-else-if="question">
        <div class="mb-4 text-center sm:mb-6">
          <template v-if="mode === 'cloze' && question.target.example">
            <p class="mb-2 text-xs font-semibold uppercase tracking-wider text-indigo-500 dark:text-indigo-400">
              Part 5 克漏字
            </p>
            <p class="text-lg font-semibold leading-relaxed text-slate-800 dark:text-slate-100 sm:text-xl">
              {{
                status === 'answered'
                  ? question.target.example
                  : blankExample(question.target.example, question.target.word)
              }}
            </p>
            <div
              v-if="status === 'answered'"
              class="mt-3 flex items-center justify-center gap-2"
            >
              <span class="text-2xl font-extrabold text-indigo-600 dark:text-indigo-400">
                {{ question.target.word }}
              </span>
              <button
                type="button"
                class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm text-indigo-600 transition hover:bg-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-300"
                :class="{ 'animate-pulse': speaking }"
                aria-label="播放發音"
                @click="speak(question.target.word, question.target.audio)"
              >
                🔊
              </button>
            </div>
          </template>
          <div v-else class="flex items-center justify-center gap-3">
            <h1 class="break-all text-3xl font-extrabold tracking-tight min-[380px]:text-4xl sm:text-5xl">
              {{ question.target.word }}
            </h1>
            <button
              type="button"
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-lg text-indigo-600 transition hover:bg-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-300"
              :class="{ 'animate-pulse': speaking }"
              aria-label="播放發音"
              @click="speak(question.target.word, question.target.audio)"
            >
              🔊
            </button>
          </div>
          <div class="mt-2 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <span
              v-if="question.isReview"
              class="rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
            >
              錯題複習
            </span>
            <span class="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold italic dark:bg-slate-800">
              {{ question.target.pos }}
            </span>
            <span v-if="question.target.phonetic">{{ question.target.phonetic }}</span>
          </div>
        </div>

        <div class="space-y-2 sm:space-y-2.5">
          <OptionButton
            v-for="(c, i) in question.choices"
            :key="`${question.target.word}-${c.word}`"
            :index="i"
            :text="optionText(c)"
            :word="c.word"
            :zh="c.zh"
            :is-cloze="mode === 'cloze'"
            :answered="status === 'answered'"
            :is-target="c.word === question.target.word"
            :is-selected="c.word === selected"
            @pick="onPick(c.word)"
          />
        </div>

        <!-- Feedback -->
        <div v-if="status === 'answered' && !(isMobile && quiz.isCorrect.value)" class="mt-4 space-y-3 sm:mt-5">
          <div
            class="rounded-xl p-4 text-sm"
            :class="
              quiz.isCorrect.value
                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300'
                : 'bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-300'
            "
          >
            <p class="font-bold">
              {{ quiz.isCorrect.value ? '✅ 答對了！' : `❌ 答錯了，正確答案：${question.target.word}` }}
            </p>
            <p class="mt-1 opacity-90">
              <template v-if="question.target.definition">
                {{ question.target.definition }}
                <span v-if="question.target.zh"> ／ {{ question.target.zh }}</span>
              </template>
              <template v-else-if="question.target.zh">
                {{ question.target.zh }}
              </template>
            </p>
            <p v-if="!quiz.isCorrect.value" class="mt-2 italic opacity-90">
              “{{ question.target.example ?? '（此字查無例句）' }}”
            </p>
          </div>
          <button
            type="button"
            class="sticky bottom-3 w-full rounded-xl bg-indigo-600 py-3.5 font-bold text-white shadow-lg shadow-indigo-500/30 transition hover:bg-indigo-500 active:scale-[0.99]"
            @click="quiz.next"
          >
            下一題 <kbd class="ml-1 hidden rounded bg-white/20 px-1.5 text-xs sm:inline">Enter</kbd>
          </button>
        </div>
      </template>
    </section>

    <footer class="flex shrink-0 flex-col items-center gap-1 text-center text-xs text-slate-400 dark:text-slate-500">
      <p class="tabular-nums">
        已答 {{ answeredCount }} 題 · 遇過 {{ learnedCount }} 字<template v-if="sessionAccuracy !== null"> · 本次正確率 {{ sessionAccuracy }}%</template>
      </p>
      <p class="hidden sm:block">快捷鍵：1–4 選答案 · Enter 下一題</p>
    </footer>
    </main>
  </div>
</template>
