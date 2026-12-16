import type { Lang } from './backend'

/** What wakes the assistant in each language until the user writes their own phrase in Settings. */
export const DEFAULT_WAKE_PHRASES: Readonly<Record<Lang, string>> = {
  vi: 'Này trợ lý',
  en: 'Hey calendar',
  zh: '你好日历'
}

/** Why a phrase cannot be used. `unknown-word`: the app does not know how it sounds. */
export type WakePhraseProblem = 'too-short' | 'too-long' | 'wrong-script' | 'unknown-word'

/** Fewer syllables are also heard in ordinary speech. */
export const MIN_WAKE_SYLLABLES = 3
export const MAX_WAKE_WORDS = 6

/** One space between words, no punctuation at the ends. */
export function cleanWakePhrase(phrase: string): string {
  return phrase
    .normalize('NFC')
    .replace(/[\s,，、]+/gu, ' ')
    .replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, '')
}
