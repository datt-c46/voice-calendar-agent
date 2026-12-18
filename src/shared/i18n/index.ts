import type { Lang } from '../backend'
import { en } from './en'
import { vi, type Messages } from './vi'
import { zh } from './zh'

export type { Messages } from './vi'

const MESSAGES: Readonly<Record<Lang, Messages>> = { vi, en, zh }

/**
 * The languages to choose from, each named in itself and in English, with the country whose flag stands for it, named in
 * English. English is British, as its dates and times (en.ts).
 */
export const LANGUAGES: ReadonlyArray<{
  id: Lang
  name: string
  english: string
  country: string
}> = [
  { id: 'vi', name: 'Tiếng Việt', english: 'Vietnamese', country: 'Vietnam' },
  { id: 'en', name: 'English', english: 'English', country: 'United Kingdom' },
  { id: 'zh', name: '中文', english: 'Chinese', country: 'China' }
]

/**
 * The language picker of the first start speaks English whatever the language: the user has not chosen one yet, and
 * each language is also named in itself there.
 */
export const LANGUAGE_PICKER = {
  title: 'Choose your language',
  about:
    'The app, the assistant’s voice and its wake phrase all use this language. You can change it later in Settings.',
  go: 'Continue'
} as const

export const isLang = (value: unknown): value is Lang =>
  typeof value === 'string' && Object.hasOwn(MESSAGES, value)

// The main process and the renderer each hold the language in their own copy of this module; the renderer sets both.
let current: Lang = 'vi'
const listeners = new Set<() => void>()

export const getLang = (): Lang => current

export function setLang(lang: Lang): void {
  if (lang === current) return
  current = lang
  listeners.forEach((listener) => listener())
}

export function onLangChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The texts of the chosen language. */
export const text = (): Messages => MESSAGES[current]
