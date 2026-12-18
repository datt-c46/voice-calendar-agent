import type { Lang, UserSettings } from '../../../shared/backend'
import type { PiperVoiceModelInfo } from '../../../shared/ipc'

/** Gemini's voices speak every language, at their own speed; their names are described in Vietnamese. */
export const isGeminiVoice = (id: string): boolean => id.startsWith('gemini-')

export function voicesFor(voices: PiperVoiceModelInfo[], language: Lang): PiperVoiceModelInfo[] {
  return voices.filter((voice) => isGeminiVoice(voice.id) || voice.lang.slice(0, 2) === language)
}

export function voiceName(voice: PiperVoiceModelInfo, language: Lang): string {
  const name = voice.name || voice.id
  return isGeminiVoice(voice.id) && language !== 'vi' ? name.replace(/ \(.*\)$/, '') : name
}

/** What to save for another language. A voice known not to speak it gives way to the server's default. */
export function languagePatch(
  language: Lang,
  ttsVoiceId: string | null,
  voices: PiperVoiceModelInfo[] | null
): Partial<UserSettings> {
  const speaks =
    ttsVoiceId === null ||
    voices === null ||
    voicesFor(voices, language).some((voice) => voice.id === ttsVoiceId)
  return speaks ? { language } : { language, ttsVoiceId: null }
}

/** What reads the answers aloud: Piper, the server's own voices, or Gemini with the user's own key. */
export const TTS_ENGINES = ['piper', 'gemini'] as const
export type TtsEngine = (typeof TTS_ENGINES)[number]

/** Gemini exactly when one of its voices is saved; no saved voice is Piper's default one. */
export const engineOf = (ttsVoiceId: string | null): TtsEngine =>
  ttsVoiceId !== null && isGeminiVoice(ttsVoiceId) ? 'gemini' : 'piper'

/** The voices of one engine that speak the language. */
export function voicesOfEngine(
  voices: PiperVoiceModelInfo[],
  engine: TtsEngine,
  language: Lang
): PiperVoiceModelInfo[] {
  return voicesFor(voices, language).filter((voice) => engineOf(voice.id) === engine)
}

/**
 * What to save for another engine: Piper's default voice, or the first of Gemini's (the server's default one). null:
 * the list has none of Gemini's.
 */
export function enginePatch(
  engine: TtsEngine,
  voices: PiperVoiceModelInfo[]
): Pick<UserSettings, 'ttsVoiceId'> | null {
  if (engine === 'piper') return { ttsVoiceId: null }
  const first = voices.find((voice) => isGeminiVoice(voice.id))
  return first ? { ttsVoiceId: first.id } : null
}

/** Whether Gemini can be chosen: `no-key`: the user has no Gemini key; `off`: the server does not offer its voices. */
export type GeminiState = 'ready' | 'no-key' | 'off'

/**
 * The server lists Gemini's voices only to users with a key, so while the key is not known (null) the list tells.
 * Without a key it is 'no-key' whatever the list, also before it is read or when it failed to load. null: not known yet.
 */
export function geminiState(
  hasKey: boolean | null,
  voices: PiperVoiceModelInfo[] | null
): GeminiState | null {
  if (hasKey === false) return 'no-key'
  if (voices === null) return null
  const offered = voices.some((voice) => isGeminiVoice(voice.id))
  if (hasKey === null) return offered ? 'ready' : null
  if (!hasKey) return 'no-key'
  return offered ? 'ready' : 'off'
}

/** The list without entries a menu cannot show. */
export async function readVoices(): Promise<PiperVoiceModelInfo[]> {
  const voices = await window.api.getPiperVoices()
  return voices.filter(
    (voice) =>
      voice &&
      typeof voice.id === 'string' &&
      voice.id.length > 0 &&
      typeof voice.name === 'string' &&
      typeof voice.lang === 'string'
  )
}
