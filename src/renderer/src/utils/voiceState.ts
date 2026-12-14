import type { VadState } from '../hooks/useVoiceActivity'

/**
 * State to show once the assistant has finished reading an answer aloud ("Nghe lại" included):
 * back to the finished-turn state while the microphone is on, idle when it is off — never "listening" with it off.
 */
export function stateAfterPlayback(microphoneOn: boolean): VadState {
  return microphoneOn ? 'success' : 'idle'
}
