<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { maskWord } from './api'
import LevelUpBanner from './components/LevelUpBanner.vue'
import OptionButton from './components/OptionButton.vue'
import { STREAK_TO_LEVEL_UP, useQuiz } from './composables/useQuiz'
import { useSpeech } from './composables/useSpeech'
import { useTheme } from './composables/useTheme'

const quiz = useQuiz()
const { level, streak, status, question, selected, showZh, zhLoading, banner, errorMsg, wrongCount } = quiz
const { speak, speaking } = useSpeech()
const theme = useTheme()

const optionText = (c: NonNullable<typeof question.value>['choices'][number]) =>
  showZh.value && c.zh ? c.zh : maskWord(c.definition, c.word)

function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && status.value === 'answered') {
    e.preventDefault()
    quiz.next()
  } else if (status.value === 'answering' && /^[1-4]$/.test(e.key) && question.value) {
    quiz.answer(question.value.choices[Number(e.key) - 1].word)
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  void quiz.load()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <LevelUpBanner :banner="banner" />

  <main class="mx-auto flex min-h-[100dvh] max-w-xl flex-col gap-3 px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:gap-4 sm:px-4 sm:py-10">
    <!-- Header -->
    <header class="flex items-center justify-between">
      <div class="flex items-center gap-3">
        <span
          class="rounded-lg bg-indigo-600 px-3 py-1 text-sm font-extrabold tracking-wide text-white shadow"
          :key="level"
        >
          Level: {{ level }}
        </span>
        <button
          v-if="wrongCount > 0"
          type="button"
          class="rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-700 transition hover:bg-amber-200 active:scale-95 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
          title="立刻複習錯題"
          @click="quiz.reviewNow"
        >
          錯題 {{ wrongCount }}
        </button>
      </div>
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-white dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          @click="quiz.toggleZh"
        >
          {{ showZh ? '中文' : 'English' }}
          <span v-if="zhLoading" class="ml-1 animate-pulse">…</span>
        </button>
        <button
          type="button"
          class="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm transition hover:bg-white dark:border-slate-700 dark:hover:bg-slate-800"
          :aria-label="'切換主題'"
          @click="theme.toggle"
        >
          {{ theme.dark.value ? '☀️' : '🌙' }}
        </button>
      </div>
    </header>

    <!-- Streak -->
    <section>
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
      class="rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-200/60 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none sm:rounded-3xl sm:p-8"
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
          <div class="flex items-center justify-center gap-3">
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
            :key="c.word"
            :index="i"
            :text="optionText(c)"
            :word="c.word"
            :answered="status === 'answered'"
            :is-target="c.word === question.target.word"
            :is-selected="c.word === selected"
            @pick="quiz.answer(c.word)"
          />
        </div>

        <!-- Feedback -->
        <div v-if="status === 'answered'" class="mt-4 space-y-3 sm:mt-5">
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

    <p class="hidden text-center text-xs text-slate-400 sm:block">快捷鍵：1–4 選答案 · Enter 下一題</p>
  </main>
</template>
