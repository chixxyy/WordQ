import { ref } from 'vue'

let audio: HTMLAudioElement | null = null
let utter: SpeechSynthesisUtterance | null = null // 持有引用，避免 Chrome 提前 GC 導致不出聲

function pickVoice(): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'))
  return (
    voices.find((v) => v.lang === 'en-US' && /samantha|google|alex|aaron/i.test(v.name)) ??
    voices.find((v) => v.lang === 'en-US') ??
    voices[0]
  )
}

/** 優先播 Dictionary API 音檔；載入/播放失敗則退回 Web Speech API */
export function useSpeech() {
  const speaking = ref(false)

  function tts(word: string) {
    if (!('speechSynthesis' in window)) return
    if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel()
    utter = new SpeechSynthesisUtterance(word)
    utter.lang = 'en-US'
    utter.rate = 0.9
    const v = pickVoice()
    if (v) utter.voice = v
    utter.onstart = () => (speaking.value = true)
    utter.onend = utter.onerror = () => (speaking.value = false)
    setTimeout(() => speechSynthesis.speak(utter!), 50)
  }

  function speak(word: string, audioUrl?: string) {
    audio?.pause()
    if (!audioUrl) return tts(word)
    const a = new Audio(audioUrl)
    audio = a
    let fell = false
    const fallback = () => {
      if (fell) return
      fell = true
      speaking.value = false
      tts(word)
    }
    a.onerror = fallback
    a.onplaying = () => (speaking.value = true)
    a.onended = () => (speaking.value = false)
    a.play().catch(fallback)
  }

  // 部分瀏覽器需先觸發載入語音清單
  if ('speechSynthesis' in window) speechSynthesis.getVoices()

  return { speaking, speak }
}
