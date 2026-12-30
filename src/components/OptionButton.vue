<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  index: number
  text: string
  word: string
  zh?: string
  isCloze?: boolean
  answered: boolean
  isTarget: boolean
  isSelected: boolean
}>()
const emit = defineEmits<{ pick: [] }>()

function onClick(e: MouseEvent) {
  ;(e.currentTarget as HTMLButtonElement | null)?.blur()
  emit('pick')
}

const state = computed(() => {
  if (!props.answered) return 'idle'
  if (props.isTarget) return 'correct'
  if (props.isSelected) return 'wrong'
  return 'dim'
})

const styles = {
  idle: 'border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50 active:scale-[0.99] dark:border-slate-700 dark:bg-slate-800/60 dark:hover:border-indigo-400 dark:hover:bg-slate-800',
  correct: 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10',
  wrong: 'border-rose-500 bg-rose-50 dark:bg-rose-500/10',
  dim: 'border-slate-200 bg-white opacity-50 dark:border-slate-800 dark:bg-slate-800/30',
}
</script>

<template>
  <button
    type="button"
    :disabled="answered"
    class="flex w-full items-start gap-3 rounded-xl border-2 p-3.5 text-left text-[15px] leading-snug transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:cursor-default sm:p-4"
    :class="styles[state]"
    @click="onClick"
  >
    <span
      class="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-500 dark:bg-slate-700 dark:text-slate-300"
      :class="{
        '!bg-emerald-500 !text-white': state === 'correct',
        '!bg-rose-500 !text-white': state === 'wrong',
      }"
    >
      {{ state === 'correct' ? '✓' : state === 'wrong' ? '✗' : index + 1 }}
    </span>
    <span class="min-w-0 flex-1 break-words">
      <span :class="{ 'font-semibold': isCloze }">{{ text }}</span>
      <span
        v-if="answered && !isCloze"
        class="mt-1 block text-xs font-semibold text-slate-500 dark:text-slate-400"
      >
        → {{ word }}
      </span>
      <span
        v-else-if="answered && isCloze && zh"
        class="mt-1 block text-xs font-semibold text-slate-500 dark:text-slate-400"
      >
        {{ zh }}
      </span>
    </span>
  </button>
</template>
