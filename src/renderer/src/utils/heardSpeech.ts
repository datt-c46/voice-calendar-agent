import type { Lang } from '../../../shared/backend'
import type { LocalSpeechResult } from '../../../shared/ipc'

/** What one piece of speech means for the assistant. */
export interface HeardSpeech {
  /** It starts with the wake phrase. */
  wake: boolean
  /** The command as the on-device model wrote it; null ⇒ it was not sure of it, or does not know the language. */
  text: string | null
  /** The command without the wake phrase; null ⇒ only the wake phrase was said. */
  audio: Float32Array | null
}

/** Reads the on-device result; `null` (model missing or failed) leaves everything to the server. */
export function readHeardSpeech(audio: Float32Array, local: LocalSpeechResult | null): HeardSpeech {
  if (!local) return { wake: false, text: null, audio }
  if (!local.command) return { wake: local.wake, text: null, audio: null }
  return {
    wake: local.wake,
    text: local.text,
    audio: audio.subarray(Math.min(local.startSample, audio.length))
  }
}

/**
 * On-device text of at most this many words is used as it is. The server's model is far larger and writes sentences
 * down better, but of a word or two it has too little to go by and sometimes writes something else altogether
 * ("báo thức" as "mở toang"); the small model stays with the sounds. See resources/stt-vi/README.md for the numbers.
 */
export const SHORT_COMMAND_WORDS = 2

export interface CommandWords {
  text: string
  /** Known only when the server wrote the text. */
  language?: Lang
  /** Who wrote it down. */
  by: 'device' | 'server'
}

/**
 * The words of a command. A short one that the on-device model is sure of is used as it is. Any other goes to the
 * server (`askServer`); when the server cannot tell (it is down, has no speech model, or heard nothing), the on-device
 * text is used after all. Fails as `askServer` did when there is no such text.
 */
export async function commandWords(
  heard: Pick<HeardSpeech, 'text'>,
  askServer: () => Promise<{ text: string; language?: Lang }>
): Promise<CommandWords> {
  const own = heard.text?.trim() || null
  if (own && own.split(/\s+/u).length <= SHORT_COMMAND_WORDS) return { text: own, by: 'device' }
  let answer: { text: string; language?: Lang }
  try {
    answer = await askServer()
  } catch (error) {
    if (own) return { text: own, by: 'device' }
    throw error
  }
  const text = answer.text.trim()
  if (!text && own) return { text: own, by: 'device' }
  return { text, language: answer.language, by: 'server' }
}
