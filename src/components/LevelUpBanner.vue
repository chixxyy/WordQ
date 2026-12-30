<script setup lang="ts">
import type { Level } from '../types'

defineProps<{ banner: { from: Level; to: Level | null; down?: boolean } | null }>()
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-500 ease-out"
      enter-from-class="-translate-y-full opacity-0"
      leave-active-class="transition duration-500 ease-in"
      leave-to-class="-translate-y-full opacity-0"
    >
      <div
        v-if="banner"
        role="status"
        aria-live="polite"
        class="pointer-events-none fixed inset-x-0 top-0 z-[100] flex justify-center px-4 pb-4 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)]"
      >
      <div
        class="flex items-center gap-3 rounded-2xl px-6 py-4 text-white shadow-2xl"
        :class="
          banner.down
            ? 'bg-gradient-to-r from-slate-600 to-slate-500'
            : 'bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500'
        "
      >
        <span class="animate-bounce text-3xl">{{ banner.down ? '📉' : '🎉' }}</span>
        <div v-if="banner.to">
          <div class="text-xs font-semibold uppercase tracking-widest opacity-80">
            {{ banner.down ? '連錯 2 題，降級' : 'Level Up!' }}
          </div>
          <div class="text-xl font-extrabold">{{ banner.from }} → {{ banner.to }}</div>
        </div>
        <div v-else>
          <div class="text-xs font-semibold uppercase tracking-widest opacity-80">Congratulations</div>
          <div class="text-xl font-extrabold">你已通關 C2！</div>
        </div>
      </div>
      </div>
    </Transition>
  </Teleport>
</template>
