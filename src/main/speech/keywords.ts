import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pinyin } from 'pinyin-pro'
import {
  cleanWakePhrase,
  MAX_WAKE_WORDS,
  MIN_WAKE_SYLLABLES,
  type WakePhraseProblem
} from '../../shared/wakePhrase'

/**
 * The keyword model hears sounds, not letters: a phrase is given to it as its token line, or cannot be used. Several
 * lines are several ways to hear it.
 */
export type KeywordTokens = { tokens: string } | { problem: WakePhraseProblem }

const INITIAL = /^(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])/

/** 你好 → `n ǐ h ǎo`. */
export function chineseTokens(phrase: string, known: ReadonlySet<string>): KeywordTokens {
  const characters = cleanWakePhrase(phrase).replace(/ /g, '')
  if (!/^\p{Script=Han}+$/u.test(characters)) return { problem: 'wrong-script' }
  const syllables = pinyin(characters, { type: 'array' })
  if (syllables.length < MIN_WAKE_SYLLABLES) return { problem: 'too-short' }
  if (syllables.length > MAX_WAKE_WORDS) return { problem: 'too-long' }
  const tokens = syllables.flatMap((syllable) => {
    const initial = INITIAL.exec(syllable)?.[0] ?? ''
    return [initial, syllable.slice(initial.length)].filter(Boolean)
  })
  return tokens.every((token) => known.has(token))
    ? { tokens: tokens.join(' ') }
    : { problem: 'unknown-word' }
}

/**
 * How the model hears a phrase where that is not what the dictionary says. It knows English and Chinese, and in a noisy
 * or echoing room it takes "Hi agent" for "hǎi yī zhèn"; the last T is hardly ever spoken. Measured in
 * resources/kws-en-zh/README.md.
 */
const HEARD_AS: Readonly<Record<string, readonly string[]>> = {
  'HI AGENT': ['HH AY1 EY1 JH AH0 N', 'h ǎi y ī zh èn', 'h ái y ī zh èn', 't ā y ī zh èn']
}

/** hey calendar → `HH EY1 K AE1 L AH0 N D ER0`; `pronunciations` is the text of the model's `en.phone`. */
export function englishTokens(phrase: string, pronunciations: string): KeywordTokens {
  const words = cleanWakePhrase(phrase).toUpperCase().replace(/’/g, "'").split(' ')
  if (!words.every((word) => /^[A-Z][A-Z']*$/.test(word))) return { problem: 'wrong-script' }
  if (words.length > MAX_WAKE_WORDS) return { problem: 'too-long' }
  const heard = HEARD_AS[words.join(' ')]
  if (heard) return { tokens: heard.join('\n') }
  const phones: string[] = []
  for (const word of words) {
    const line = new RegExp(`^${word}[ \\t]+(.+)$`, 'm').exec(pronunciations)?.[1]
    if (!line) return { problem: 'unknown-word' }
    phones.push(...line.trim().split(/\s+/))
  }
  // Every syllable has one vowel, and only vowels carry a stress digit.
  if (phones.filter((phone) => /\d$/.test(phone)).length < MIN_WAKE_SYLLABLES)
    return { problem: 'too-short' }
  return { tokens: phones.join(' ') }
}

/** Reads the model's token list and pronunciations once per phrase. */
export function keywordTokens(
  modelDir: string
): (language: 'en' | 'zh', phrase: string) => Promise<KeywordTokens> {
  const known = new Map<string, Promise<KeywordTokens>>()
  const read = (file: string): Promise<string> => readFile(join(modelDir, file), 'utf8')

  async function convert(language: 'en' | 'zh', phrase: string): Promise<KeywordTokens> {
    if (language === 'en') return englishTokens(phrase, await read('en.phone'))
    const lines = (await read('tokens.txt')).split('\n')
    return chineseTokens(phrase, new Set(lines.map((line) => line.split(' ')[0] ?? '')))
  }

  return (language, phrase) => {
    const key = `${language}:${phrase}`
    let result = known.get(key)
    if (!result) {
      result = convert(language, phrase).catch((error: unknown) => {
        known.delete(key) // the model may be installed later
        throw error
      })
      known.set(key, result)
    }
    return result
  }
}
