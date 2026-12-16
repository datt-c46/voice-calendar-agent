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
