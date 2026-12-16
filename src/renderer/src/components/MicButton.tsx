import type { CSSProperties } from 'react'
import type { VoiceControls } from './VoiceWorkspace'
import { MicIcon } from './icons'
import { useText } from '../hooks/useText'

/**
 * The microphone switch of the input bar. It shows a microphone while the app is not listening, also while it waits for
 * the wake phrase, and four dots that move with the voices while it is.
 */
export function MicButton({
  voice,
  disabled
}: {
  voice: VoiceControls
  disabled?: boolean
}): React.JSX.Element {
  const { mic: t } = useText()
  if (voice.listening) {
    return (
      <button type="button" className="mic-btn mic-btn-stop" onClick={voice.stop} title={t.stop}>
        <VoiceDots level={voice.talkLevel} />
        <span className="sr-only">{t.stop}</span>
      </button>
    )
  }
  const opening = voice.state === 'initializing'
  const look = opening ? ' is-opening' : voice.state === 'asleep' ? ' is-waiting' : ''
  const name = opening ? t.opening : t.start
  return (
    <button
      type="button"
      className={`mic-btn mic-btn-start${look}`}
      onClick={voice.start}
      disabled={opening || disabled}
      title={disabled ? t.signInFirst : name}
    >
      <MicIcon size={20} />
      <span className="sr-only">{name}</span>
    </button>
  )
}

/** Four dots in a row. A wave runs through them, as high as `level` (0 to 1): at 0 they lie still. */
function VoiceDots({ level }: { level: number }): React.JSX.Element {
  return (
    <span
      className="voice-dots"
      style={{ '--talk-level': level } as CSSProperties}
      aria-hidden="true"
    >
      <i />
      <i />
      <i />
      <i />
    </span>
  )
}
