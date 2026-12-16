import React from 'react'
import { useDeviceSettings } from '../hooks/useDeviceSettings'
import { useText } from '../hooks/useText'
import type { VadState } from '../hooks/useVoiceActivity'

interface VoiceActivityIndicatorProps {
  vadState: VadState
  isSpeechDetected: boolean
  /** Signed out: the mic button is disabled, so say why instead of "ready". */
  signedOut?: boolean
  /** Wake phrase mode: say when it stops listening by itself. */
  sleepsWhenIdle?: boolean
  wakePhrase: string
}

/** Colour of the status dot; each tone carries a meaning (see main.css `.tone-*`). */
type Tone = 'idle' | 'busy' | 'active' | 'live' | 'ok' | 'error'

const TONES: Record<VadState, Tone> = {
  idle: 'idle',
  asleep: 'idle',
  initializing: 'busy',
  listening: 'active',
  speaking: 'live',
  'speech-ended': 'ok',
  transcribing: 'busy',
  processing: 'busy',
  'speaking-assistant': 'active',
  success: 'ok',
  error: 'error'
}

export const VoiceActivityIndicator: React.FC<VoiceActivityIndicatorProps> = ({
  vadState,
  isSpeechDetected,
  signedOut = false,
  sleepsWhenIdle = false,
  wakePhrase
}) => {
  const { voice: t, duration } = useText()
  const { awakeSeconds } = useDeviceSettings()
  const [mainText, subText] =
    vadState === 'asleep'
      ? t.asleep(wakePhrase)
      : signedOut && vadState === 'idle'
        ? t.states.signedOut
        : sleepsWhenIdle && vadState === 'listening'
          ? t.awake(duration(awakeSeconds))
          : t.states[vadState]
  const tone: Tone = isSpeechDetected ? 'live' : TONES[vadState]

  return (
    <div className={`vad-status tone-${tone}`} role="status">
      <div className="vad-status-row">
        <span className="status-dot" aria-hidden="true"></span>
        <span className="vad-main-text">{mainText}</span>
      </div>
      <div className="vad-subtext">{subText}</div>
    </div>
  )
}
