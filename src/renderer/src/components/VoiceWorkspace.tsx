import { useEffect, useEffectEvent, type ReactNode } from 'react'
import { useDeviceSettings } from '../hooks/useDeviceSettings'
import {
  useVoiceActivity,
  type AgentExecutionResult,
  type VadState
} from '../hooks/useVoiceActivity'
import { useText } from '../hooks/useText'
import type { WakePhrase } from '../hooks/useWakePhrase'
import { saveDeviceSettings } from '../utils/deviceSettings'
import { talkLevel } from '../utils/voiceState'
import { VoiceStatusCard } from './VoiceStatusCard'

/** What the input bar needs to switch the microphone and the wake phrase on and off. */
export interface VoiceControls {
  state: VadState
  /** Every utterance is taken as a command. */
  listening: boolean
  /** How loud somebody is talking right now (0 to 1). */
  talkLevel: number
  /** Why the microphone or the last command failed. */
  error: string | null
  start: () => void
  stop: () => void
  /** What to say to wake the assistant, in the chosen language. */
  wakePhrase: string
  wakeEnabled: boolean
  /** null until it is known whether the on-device model of the language is installed. */
  wakeAvailable: boolean | null
  setWakeEnabled: (on: boolean) => void
}

interface VoiceWorkspaceProps {
  wake: WakePhrase
  onVoiceCommand: (text: string) => Promise<AgentExecutionResult | undefined>
  /** The system-wide shortcut was pressed: close what keeps the microphone off; false when it has to stay off. */
  onShortcut: () => boolean
  /** A dialog is open: the microphone is off meanwhile. */
  suspended: boolean
  /** Signed out: listening would only produce errors. */
  disabled: boolean
  /** Goes under the status card, in the side column of a wide window. */
  side: ReactNode
  children: (voice: VoiceControls) => ReactNode
}

const LISTENING_STATES: ReadonlySet<VadState> = new Set([
  'listening',
  'speaking',
  'speech-ended',
  'transcribing',
  'processing',
  'speaking-assistant',
  'success'
])

/** Owns the voice session: shows its status card and hands its switches to the input bar. */
export function VoiceWorkspace({
  wake,
  onVoiceCommand,
  onShortcut,
  suspended,
  disabled,
  side,
  children
}: VoiceWorkspaceProps): React.JSX.Element {
  const { app: t } = useText()
  const { wakeEnabled } = useDeviceSettings()
  const waitForPhrase = wakeEnabled && wake.available === true
  const voice = useVoiceActivity({ onVoiceCommand, sleepWhenIdle: waitForPhrase })
  const { vadState, start, stop } = voice

  useEffect(() => {
    if (suspended) stop()
  }, [suspended, stop])

  // Microphone off and the wake phrase wanted: start waiting for it. A failed start (state `error`) is not retried.
  const shouldWait = waitForPhrase && !disabled && !suspended
  useEffect(() => {
    if (shouldWait && vadState === 'idle') void start('asleep')
    if (!shouldWait && vadState === 'asleep') stop()
  }, [shouldWait, vadState, start, stop])

  // The shortcut does what the microphone button does, also while a dialog is open.
  const shortcutPressed = useEffectEvent(() => {
    if (disabled || !onShortcut()) return
    if (LISTENING_STATES.has(vadState)) stop()
    else void start()
  })
  useEffect(() => window.api.onShortcut(() => shortcutPressed()), [])

  return (
    <>
      <aside className="side-panel" aria-label={t.side}>
        <VoiceStatusCard
          voice={voice}
          signedOut={disabled}
          sleepsWhenIdle={waitForPhrase}
          wakePhrase={wake.phrase}
        />
        <div className="side-scroll">{side}</div>
      </aside>
      {children({
        state: vadState,
        listening: LISTENING_STATES.has(vadState),
        talkLevel: talkLevel(voice),
        error: voice.error,
        start: () => void start(),
        stop,
        wakePhrase: wake.phrase,
        wakeEnabled: waitForPhrase,
        wakeAvailable: wake.available,
        setWakeEnabled: (on) => {
          saveDeviceSettings({ wakeEnabled: on })
          // A microphone that could not be opened is tried again when the box is ticked again.
          if (on && vadState === 'error') stop()
        }
      })}
    </>
  )
}
