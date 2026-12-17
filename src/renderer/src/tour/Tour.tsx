import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { VoiceControls } from '../components/VoiceWorkspace'
import { MutedIcon, SpeakerIcon } from '../components/icons'
import { useText } from '../hooks/useText'
import { smoothly } from '../look/look'
import { defaultTtsService } from '../services/tts/ttsService'
import type { ChatMessage } from '../utils/chatState'
import { deviceSettings } from '../utils/deviceSettings'
import { sayAsGuide } from './guideVoice'
import { signInVoice } from './signInVoice'
import { followTarget, isShown, shownTarget } from './spotlight'
import { isMicOff, nextStep, stepAt, STEPS, type StepId, type TourFacts } from './steps'
import './tour.css'

/** So that the user sees what their click did before the light moves on. */
const MOVE_ON_MS = 450
const CONTROLS = 'button, input, textarea, select, a[href], summary'

interface TourProps {
  signedIn: boolean
  signingIn: boolean
  draft: string
  processing: boolean
  messages: readonly ChatMessage[]
  voice: VoiceControls
  /** Puts a text into the input bar. */
  onDraft: (text: string) => void
  onEnd: () => void
}

const controlsIn = (element: Element | null): HTMLElement[] =>
  element
    ? [element, ...element.querySelectorAll(CONTROLS)].filter(
        (one): one is HTMLElement =>
          one instanceof HTMLElement && one.matches(`:is(${CONTROLS}):enabled, a[href], summary`)
      )
    : []

/**
 * Shows a new user around: the part of the app a step is about is lit and everything else is dark, and a guide beside
 * it says what to do there, also aloud. The user does it for real; only the lit part takes clicks.
 */
export function Tour({
  signedIn,
  signingIn,
  draft,
  processing,
  messages,
  voice,
  onDraft,
  onEnd
}: TourProps): React.JSX.Element {
  const texts = useText()
  const t = texts.tour
  const now: TourFacts = {
    signingIn,
    draft,
    processing,
    answers: messages.filter(({ sender }) => sender === 'assistant').length,
    voice: voice.state,
    voiceError: voice.error,
    wakePhrase: voice.wakePhrase,
    wakeEnabled: voice.wakeEnabled
  }
  const [{ at, atStart, finished }, setProgress] = useState(() => ({
    at: stepAt(signedIn ? 'welcome' : 'signIn'),
    atStart: now,
    finished: new Set<StepId>() as ReadonlySet<StepId>
  }))
  const [muted, setMuted] = useState(() => deviceSettings().speak === 'never')
  const step = STEPS[at]
  const { text, example, aloud } = step.guidance(texts, now)
  const usable = step.usable === true || step.done !== undefined
  const done = step.done?.(now, atStart) === true
  const isLast = at === STEPS.length - 1
  const tourRef = useRef<HTMLDivElement>(null)
  const guideRef = useRef<HTMLDivElement>(null)
  const id = useId()

  /** The tour has switched the microphone on: it does not stay on behind the user's back. */
  function closeMicrophone(): void {
    if ((step.id === 'mic' || step.id === 'micOff') && !isMicOff(now)) voice.stop()
  }
  function end(): void {
    closeMicrophone()
    onEnd()
  }
  function goOn(wasDone: boolean): void {
    if (!wasDone) closeMicrophone()
    const nowFinished = wasDone ? new Set(finished).add(step.id) : finished
    const next = nextStep(at, now, { finished: nowFinished, isShown })
    if (next === null) end()
    else setProgress({ at: next, atStart: now, finished: nowFinished })
  }

  const moveOn = useEffectEvent(() => goOn(true))
  useEffect(() => {
    if (!done) return undefined
    const timer = setTimeout(() => moveOn(), MOVE_ON_MS)
    return () => clearTimeout(timer)
  }, [done, at])

  useLayoutEffect(() => {
    shownTarget(step.target)?.scrollIntoView({ block: 'nearest', behavior: smoothly() })
    return followTarget(tourRef.current!, guideRef.current!, step.target)
  }, [step])

  useEffect(() => {
    if (muted || !aloud) return undefined
    const recording = step.id === 'signIn' ? signInVoice() : undefined
    return sayAsGuide(text, defaultTtsService, { recording })
  }, [muted, aloud, text, step])

  // The focus goes to what is to be used now, and comes back when that was switched off for a moment.
  const focusedAt = useRef(-1)
  useEffect(() => {
    const isLost = [document.body, guideRef.current].includes(
      document.activeElement as HTMLElement | null
    )
    if (focusedAt.current === at && !isLost) return
    focusedAt.current = at
    const own = guideRef.current?.querySelector<HTMLElement>('.tour-next')
    const controls = controlsIn(shownTarget(step.target))
    const field = controls.find((control) => control.matches('textarea'))
    const target = own ?? field ?? controls[0] ?? guideRef.current
    target?.focus({ preventScroll: true })
  }, [at, step, text])

  /** The keyboard reaches no more than the mouse does: the guide, and the lit part when it is to be used. */
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.isComposing) return
    const focused = document.activeElement as HTMLElement | null
    const lit = usable ? shownTarget(step.target) : null
    if (event.key === 'Escape') end()
    else if (event.key === 'Tab') {
      const stops = [...controlsIn(lit), ...controlsIn(guideRef.current)]
      const from = focused ? stops.indexOf(focused) : -1
      const to = event.shiftKey ? Math.max(from, 0) - 1 : from + 1
      stops[(to + stops.length) % stops.length]?.focus()
    } else if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      guideRef.current?.contains(focused) ||
      lit?.contains(focused)
    ) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
  })
  useEffect(() => {
    const listen = (event: KeyboardEvent): void => onKey(event)
    document.addEventListener('keydown', listen, { capture: true })
    return () => document.removeEventListener('keydown', listen, { capture: true })
  }, [])

  const { title } = t.steps[step.id]
  const toFill = step.id === 'write' && !processing && draft.trim() === '' ? example : undefined
  return createPortal(
    <div
      ref={tourRef}
      className="tour"
      data-step={step.id}
      {...(usable ? { 'data-usable': '' } : {})}
    >
      <div className="tour-shade" />
      <div className="tour-light" aria-hidden="true" />
      <div
        ref={guideRef}
        className="tour-guide"
        role="dialog"
        aria-label={t.label}
        aria-describedby={id}
        tabIndex={-1}
      >
        <header className="tour-head">
          <h2>{title}</h2>
          <button
            type="button"
            className="tour-tool"
            aria-label={muted ? t.unmute : t.mute}
            title={muted ? t.unmute : t.mute}
            onClick={() => setMuted(!muted)}
          >
            {muted ? <MutedIcon size={18} /> : <SpeakerIcon size={18} />}
          </button>
          <button
            type="button"
            className="tour-tool tour-close"
            aria-label={t.close}
            title={t.close}
            onClick={end}
          >
            ×
          </button>
        </header>
        <div id={id} aria-live="polite">
          <p>{text}</p>
          {example && <q className="tour-example">{example}</q>}
        </div>
        <footer className="tour-foot">
          <span className="tour-progress" aria-hidden="true">
            <i style={{ width: `${(100 * at) / (STEPS.length - 1)}%` }} />
          </span>
          {step.id === 'welcome' && (
            <button type="button" className="btn btn-sm" onClick={end}>
              {t.later}
            </button>
          )}
          {step.done && (
            <button type="button" className="link-btn tour-skip" onClick={() => goOn(false)}>
              {t.skipStep}
            </button>
          )}
          {toFill && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => onDraft(toFill)}
            >
              {t.fill}
            </button>
          )}
          {!step.done && step.id !== 'signIn' && (
            <button
              type="button"
              className="btn btn-sm btn-primary tour-next"
              onClick={() => goOn(true)}
            >
              {step.id === 'welcome' ? t.start : isLast ? t.finish : t.next}
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body
  )
}
