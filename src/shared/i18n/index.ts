import type { Lang } from '../backend'
import { en } from './en'
import { vi, type Messages } from './vi'
import { zh } from './zh'

export type { Messages } from './vi'

const MESSAGES: Readonly<Record<Lang, Messages>> = { vi, en, zh }

/** The languages to choose from, each named in itself. */
export const LANGUAGES: ReadonlyArray<{ id: Lang; name: string }> = [
  { id: 'vi', name: 'Tiếng Việt' },
  { id: 'en', name: 'English' },
  { id: 'zh', name: '中文' }
]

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
