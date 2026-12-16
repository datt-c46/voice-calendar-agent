import type { ListenMode, UseVoiceActivityReturn, VadState } from '../hooks/useVoiceActivity'

/**
 * State to show once the assistant has finished reading an answer aloud again ("Nghe lại"): back to the finished-turn
 * state, or to waiting for the wake phrase; idle when the microphone is off — never "listening" with it off.
 */
export function stateAfterPlayback(microphone: ListenMode | 'off'): VadState {
  if (microphone === 'off') return 'idle'
  return microphone === 'asleep' ? 'asleep' : 'success'
}

/** What the level meter shows at most between two sentences, and at a full voice (measured with the app's own filters). */
const BACKGROUND = 0.08
const FULL_VOICE = 0.5
/** Nothing measures how loud the assistant is. */
const ASSISTANT = 0.6

/**
 * How loud somebody is talking right now, from 0 to 1: the user, or the assistant reading an answer aloud. 0 while
 * nobody talks, whatever else the microphone hears.
 */
export function talkLevel({
  isAssistantSpeaking,
  isSpeechDetected,
  audioLevel
}: Pick<
  UseVoiceActivityReturn,
  'isAssistantSpeaking' | 'isSpeechDetected' | 'audioLevel'
>): number {
  if (isAssistantSpeaking) return ASSISTANT
  if (!isSpeechDetected) return 0
  return Math.min(Math.max((audioLevel - BACKGROUND) / (FULL_VOICE - BACKGROUND), 0), 1)
}
