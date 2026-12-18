import type { Lang } from '../../../shared/backend'
import { isLang, setLang } from '../../../shared/i18n'
import { cleanWakePhrase, DEFAULT_WAKE_PHRASES } from '../../../shared/wakePhrase'

const LANGUAGE_KEY = 'voice-calendar-language'
const PHRASES_KEY = 'voice-calendar-wake-phrases'

/** The user's own wake phrases, by language; languages without one use the default. */
function ownPhrases(): Partial<Record<Lang, string>> {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(PHRASES_KEY) ?? '{}')
    if (!saved || typeof saved !== 'object') return {}
    return Object.fromEntries(
      Object.entries(saved).filter(([lang, phrase]) => isLang(lang) && typeof phrase === 'string')
    )
  } catch {
    return {}
  }
}

const listeners = new Set<() => void>()

export function onWakePhraseChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function wakePhraseOf(lang: Lang): string {
  return ownPhrases()[lang] ?? DEFAULT_WAKE_PHRASES[lang]
}

/** The default phrase is not stored, so it stays the default. */
export function saveWakePhrase(lang: Lang, phrase: string): void {
  const phrases = ownPhrases()
  const clean = cleanWakePhrase(phrase)
  if (clean === DEFAULT_WAKE_PHRASES[lang]) delete phrases[lang]
  else phrases[lang] = clean
  window.localStorage.setItem(PHRASES_KEY, JSON.stringify(phrases))
  listeners.forEach((listener) => listener())
}

/** Back to the default phrase of every language. */
export function resetWakePhrases(): void {
  window.localStorage.removeItem(PHRASES_KEY)
  listeners.forEach((listener) => listener())
}

/** The language chosen on this machine before, or by the account signed in on it; null when there has been none. */
export function storedLanguage(): Lang | null {
  const saved = window.localStorage.getItem(LANGUAGE_KEY)
  return isLang(saved) ? saved : null
}

/** Vietnamese until another language is chosen. */
export function savedLanguage(): Lang {
  return storedLanguage() ?? 'vi'
}

/** The first of the system's languages (BCP 47 tags such as `vi-VN`, `zh-Hans-CN`) that the app speaks, if any. */
export function languageOfSystem(tags: readonly string[]): Lang | null {
  for (const tag of tags) {
    const primary = tag.split(/[-_]/)[0]?.toLowerCase()
    if (isLang(primary)) return primary
  }
  return null
}

export function saveLanguage(lang: Lang): void {
  window.localStorage.setItem(LANGUAGE_KEY, lang)
  setLang(lang)
}
