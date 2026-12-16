import { text } from '../../../../shared/i18n'
import { TTSVoice, VoiceSelectionResult } from './types'

/**
 * Formats a raw Agent response message for natural spoken vocalization.
 *
 * Rules:
 * 1. Strips bullet points (•, -, *) and replaces with natural pause commas.
 * 2. Removes quotes and markdown syntax (bold, italic, code blocks).
 * 3. Translates range hyphens (e.g. 15:00 - 16:00) to the word of the language ('đến').
 * 4. Normalizes whitespace and avoids reading raw technical symbols.
 */
export function formatAgentResponseForSpeech(rawMessage: string): string {
  if (!rawMessage || rawMessage.trim().length === 0) {
    return ''
  }

  let spoken = rawMessage.trim()

  // 1. Remove markdown formatting (*, _, #, `)
  spoken = spoken.replace(/[*_#`]/g, '')

  // 2. Remove quotes (" or ')
  spoken = spoken.replace(/["']/g, '')

  // 3. Replace bullet points at start of line or after newline with conversational comma pauses
  spoken = spoken.replace(/^[•\-*]\s+/gm, ', ')
  spoken = spoken.replace(/\n+[•\-*]\s+/g, ', ')

  // 4. Replace remaining newlines with commas for pause flow
  spoken = spoken.replace(/\n+/g, ', ')

  // 5. Replace time range hyphen (e.g., "15:00 - 16:00" -> "15:00 đến 16:00")
  spoken = spoken.replace(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/g, `$1 ${text().voice.to} $2`)

  // 6. Clean up multiple spaces, consecutive commas, and awkward punctuation
  spoken = spoken.replace(/\s+/g, ' ')
  spoken = spoken.replace(/,\s*,+/g, ',')
  spoken = spoken.replace(/:\s*,/g, ':')
  spoken = spoken.replace(/,\s*\./g, '.')
  spoken = spoken.replace(/^[,\s]+/, '')

  return spoken.trim()
}

/** The voice for a locale ("vi-VN"): that locale, else its language, else the default voice with a warning. */
export function selectVoice(voices: TTSVoice[], locale: string): VoiceSelectionResult {
  if (!voices || voices.length === 0) {
    return { voice: null, speaksLanguage: false, warning: text().voice.noVoice }
  }
  const wanted = locale.toLowerCase()
  const language = wanted.split('-')[0] ?? wanted
  const localeOf = (voice: TTSVoice): string => voice.lang.replace('_', '-').toLowerCase()
  const voice =
    voices.find((v) => localeOf(v) === wanted) ??
    voices.find((v) => localeOf(v).split('-')[0] === language)
  if (voice) return { voice, speaksLanguage: true, warning: null }

  const other = voices.find((v) => v.isDefault) || voices[0]
  return {
    voice: other,
    speaksLanguage: false,
    warning: text().voice.otherVoice(`${other.name} (${other.lang})`)
  }
}
