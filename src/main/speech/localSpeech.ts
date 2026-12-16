import type { Lang } from '../../shared/backend'
import type { LocalSpeechResult } from '../../shared/ipc'
import { END_OF_SPEECH_PAUSE_MS } from '../../shared/speech'
import { DEFAULT_WAKE_PHRASES, type WakePhraseProblem } from '../../shared/wakePhrase'
import type { KeywordTokens } from './keywords'
import { numbersToDigits } from './vietnameseNumbers'
import { afterWakePhrase, vietnameseProblem, type HeardWord } from './wakePhrase'

export const SPEECH_SAMPLE_RATE = 16_000
/** Longer speech is cut here for the wake phrase, and left to the server as a command. */
export const MAX_LOCAL_SECONDS = 30
/**
 * Mean token log-probability from which the model counts as sure of its text. Below it the speech is probably not
 * Vietnamese (the model knows nothing else) or was not heard well, and only the server can tell what was said. Measured
 * with Gipformer 1.5: 89% of 584 real Vietnamese commands pass, 4 of 42 recordings too noisy to understand, and 4 of
 * 120 English and 5 of 120 Chinese sentences.
 */
export const CONFIDENT_LOG_PROB = -0.2
/** Cut this long before the first word of a command, so its first sound is kept. */
const LEAD_SECONDS = 0.15
/**
 * The spotter tells where the last sound of the phrase starts; the command is cut this much later. In Chinese that sound
 * is most of a syllable: cut right at its start, "日历" leaves an "一" in front of the command, and cut 0.08 s later the
 * command loses its first sound. In English nothing is left over.
 */
const LAST_SOUND_SECONDS = { en: 0, zh: 0.04 } as const
/**
 * Less sound than this after the wake phrase is its tail, not a command. Measured with a 0.8 s pause: after the phrase
 * alone at most 0.09 s is left, and a one-word answer ("no", "好的", "có") leaves 0.18 s or more.
 */
const MIN_COMMAND_SECONDS = 0.2
/** A recording ends with the pause that ended the speech; that silence is no part of a command. */
const PAUSE_SECONDS = END_OF_SPEECH_PAUSE_MS / 1000

export interface RecognizedTokens {
  /** A token starting with a space starts a word. */
  tokens: string[]
  timestamps: number[]
  logProbs: number[]
}

/** The small on-device Vietnamese speech-to-text model. */
export interface LocalRecognizer {
  /** Whether its files are installed. */
  isAvailable(): boolean
  load(): Promise<void>
  /** Frees its memory until it is needed again. */
  unload(): void
  /** `favoured`: a phrase to prefer over similar sounds. */
  recognize(samples: Float32Array, favoured: string): Promise<RecognizedTokens>
}

/** The small on-device English + Chinese model: it only finds a given phrase. */
export interface WakeSpotter {
  isAvailable(): boolean
  load(tokens: string): Promise<void>
  unload(): void
  /** Where the last sound of the phrase starts, in seconds; null when it was not said. */
  endOfPhrase(samples: Float32Array, tokens: string): Promise<number | null>
}

export interface LocalSpeechModels {
  vietnamese: LocalRecognizer
  spotter: WakeSpotter
  /** How a phrase sounds to the spotter. */
  keywordTokens(language: Exclude<Lang, 'vi'>, phrase: string): Promise<KeywordTokens>
}

/** Listens on this machine only: the wake phrase, and what a Vietnamese command says when that is clear enough. */
export interface LocalSpeech {
  /** The only language listened to from now on, and its wake phrase. */
  use(language: Lang, wakePhrase: string): void
  /** Why the phrase cannot be used; null when it can. */
  check(language: Lang, wakePhrase: string): Promise<WakePhraseProblem | null>
  /** Whether the model of the language in use is installed. */
  isAvailable(): boolean
  warmUp(): Promise<void>
  listen(samples: Float32Array): Promise<LocalSpeechResult>
}

export function toWords({ tokens, timestamps, logProbs }: RecognizedTokens): HeardWord[] {
  const words: HeardWord[] = []
  tokens.forEach((token, i) => {
    const text = token.replace(/[\s▁]/gu, '')
    const last = words.at(-1)
    if (!last || /^[\s▁]/u.test(token))
      words.push({ text, start: timestamps[i] ?? 0, logProbs: [] })
    else last.text += text
    const logProb = logProbs[i]
    if (logProb !== undefined) words.at(-1)?.logProbs.push(logProb)
  })
  return words.filter((word) => word.text !== '')
}

/**
 * Command text as the parser expects it. "Dời" and "rời" sound the same in the north: at the start of a command it is
 * "dời" (move).
 */
function commandText(words: readonly HeardWord[]): string {
  const text = numbersToDigits(words.map((word) => word.text).join(' ')).replace(
    /^rời(?= )/u,
    'dời'
  )
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** From `startSample` on, the recording has enough sound in it for a command. */
const holdsCommand = (samples: Float32Array, startSample: number): boolean =>
  samples.length - startSample >= (MIN_COMMAND_SECONDS + PAUSE_SECONDS) * SPEECH_SAMPLE_RATE

/** Vietnamese: one model writes everything down, and the phrase is looked for in the text. */
async function listenVietnamese(
  recognizer: LocalRecognizer,
  samples: Float32Array,
  phrase: string
): Promise<LocalSpeechResult> {
  const limit = MAX_LOCAL_SECONDS * SPEECH_SAMPLE_RATE
  const words = toWords(await recognizer.recognize(samples.subarray(0, limit), phrase))
  const after = afterWakePhrase(words, phrase)
  const wake = after !== null
  const command = words.slice(after ?? 0)
  const first = command[0]
  if (!first) return { wake, command: !wake, text: null, startSample: 0 }

  const startSample = wake
    ? Math.max(0, Math.round((first.start - LEAD_SECONDS) * SPEECH_SAMPLE_RATE))
    : 0
  const logProbs = command.flatMap((word) => word.logProbs)
  const mean = logProbs.reduce((sum, p) => sum + p, 0) / logProbs.length
  const confident = samples.length <= limit && logProbs.length > 0 && mean >= CONFIDENT_LOG_PROB
  if (wake && !confident && !holdsCommand(samples, startSample))
    return { wake, command: false, text: null, startSample: 0 }
  return { wake, command: true, text: confident ? commandText(command) : null, startSample }
}

/** English and Chinese: the phrase is found here, the command is always left to the server. */
async function listenForPhrase(
  spotter: WakeSpotter,
  samples: Float32Array,
  tokens: string,
  lastSoundSeconds: number
): Promise<LocalSpeechResult> {
  const end = await spotter.endOfPhrase(
    samples.subarray(0, MAX_LOCAL_SECONDS * SPEECH_SAMPLE_RATE),
    tokens
  )
  if (end === null) return { wake: false, command: true, text: null, startSample: 0 }
  const startSample = Math.round((end + lastSoundSeconds) * SPEECH_SAMPLE_RATE)
  return holdsCommand(samples, startSample)
    ? { wake: true, command: true, text: null, startSample }
    : { wake: true, command: false, text: null, startSample: 0 }
}

export function createLocalSpeech(models: LocalSpeechModels): LocalSpeech {
  let language: Lang = 'vi'
  let phrase = DEFAULT_WAKE_PHRASES.vi

  /** How the phrase in use sounds to the spotter; a phrase it cannot use is replaced by the default one. */
  async function tokens(lang: Exclude<Lang, 'vi'>): Promise<string> {
    const own = await models.keywordTokens(lang, phrase)
    if ('tokens' in own) return own.tokens
    const fallback = await models.keywordTokens(lang, DEFAULT_WAKE_PHRASES[lang])
    if ('tokens' in fallback) return fallback.tokens
    throw new Error(`No usable wake phrase for ${lang}`)
  }

  return {
    use(nextLanguage, nextPhrase) {
      if (nextLanguage === 'vi') models.spotter.unload()
      else models.vietnamese.unload()
      language = nextLanguage
      phrase = nextPhrase
    },
    async check(lang, candidate) {
      if (lang === 'vi') return vietnameseProblem(candidate)
      const result = await models.keywordTokens(lang, candidate)
      return 'problem' in result ? result.problem : null
    },
    isAvailable: () =>
      language === 'vi' ? models.vietnamese.isAvailable() : models.spotter.isAvailable(),
    async warmUp() {
      if (language === 'vi') await models.vietnamese.load()
      else await models.spotter.load(await tokens(language))
    },
    async listen(samples) {
      return language === 'vi'
        ? listenVietnamese(models.vietnamese, samples, phrase)
        : listenForPhrase(
            models.spotter,
            samples,
            await tokens(language),
            LAST_SOUND_SECONDS[language]
          )
    }
  }
}
