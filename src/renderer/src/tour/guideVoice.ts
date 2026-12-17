import type { TextToSpeechService } from '../services/tts/ttsService'

type Voice = Pick<TextToSpeechService, 'initialize' | 'getStatus' | 'speak' | 'stop'>
type Recording = Pick<HTMLAudioElement, 'play' | 'pause'>

interface GuideVoiceOptions {
  /** The text has been recorded: this is played instead. */
  recording?: Recording
  /** An answer that came in just now needs a moment until it is heard. */
  momentMs?: number
}

/**
 * Reads what the guide says aloud, after the answer that is being read. Says nothing when there is no voice for the
 * language. Returns how to stop it, which leaves the voice alone when something else has taken it over.
 */
export function sayAsGuide(
  text: string,
  voice: Voice,
  { recording, momentMs = 350 }: GuideVoiceOptions = {}
): () => void {
  let stopped = false
  let speaking = false
  const isBusy = (): boolean => {
    const { state, isSpeaking } = voice.getStatus()
    return isSpeaking || state === 'queued' || state === 'speaking'
  }
  const run = async (): Promise<void> => {
    await voice.initialize()
    do await new Promise((done) => setTimeout(done, momentMs))
    while (!stopped && isBusy())
    if (stopped) return
    if (recording) return recording.play()
    if (!voice.getStatus().speaksLanguage) return
    speaking = true
    await voice.speak(text)
    speaking = false
  }
  run().catch((err: unknown) => {
    if (!stopped) console.warn('[Tour] The guide cannot speak:', err)
  })
  return () => {
    stopped = true
    recording?.pause()
    if (speaking) voice.stop()
  }
}
