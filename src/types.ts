export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const
export type Level = (typeof LEVELS)[number]

export interface WordEntry {
  word: string
  pos: string
  definition: string
  example?: string
  audio?: string
  phonetic?: string
  zh?: string
}

export interface Question {
  level: Level
  target: WordEntry
  /** 已打亂，包含 target */
  choices: WordEntry[]
  isReview?: boolean
}

export type Status = 'loading' | 'answering' | 'answered' | 'error'

export type QuizMode = 'zh' | 'en' | 'cloze'
