import { ref } from 'vue'

export function useTheme() {
  const dark = ref(document.documentElement.classList.contains('dark'))
  function toggle() {
    dark.value = !dark.value
    document.documentElement.classList.toggle('dark', dark.value)
    localStorage.setItem('theme', dark.value ? 'dark' : 'light')
  }
  return { dark, toggle }
}
