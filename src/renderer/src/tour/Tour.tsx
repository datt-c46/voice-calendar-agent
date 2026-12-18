import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { VoiceControls } from '../components/VoiceWorkspace'
import { MutedIcon, SpeakerIcon } from '../components/icons'
import { useText } from '../hooks/useText'
import { smoothly } from '../look/look'
import { defaultTtsService } from '../services/tts/ttsService'
import type { AnsweringModel } from '../utils/answeringModel'
import type { ChatMessage } from '../utils/chatState'
import { deviceSettings } from '../utils/deviceSettings'
import { sayAsGuide } from './guideVoice'
import { signInVoice } from './signInVoice'
import { followTarget, isShown, shownTarget } from './spotlight'
import { firstStep, isMicOff, nextStep, type Guide, type Step, type TourFacts } from './steps'
import './tour.css'

/** So that the user sees what their click did before the light moves on. */
const MOVE_ON_MS = 450
const CONTROLS = 'button, input, textarea, select, a[href], summary'
/** Their own parts (day, month, hour…) take Tab, as everywhere. */
const PARTED_FIELDS = 'input[type="datetime-local"], input[type="date"], input[type="time"]'

interface TourProps {
  /** The tour for new users, or a guide of Help. */
  guide: Guide
  signedIn: boolean
  signingIn: boolean
  draft: string
  processing: boolean
  messages: readonly ChatMessage[]
  voice: VoiceControls
  /** The language model that answers; null until it is known. */
  model: AnsweringModel | null
  /**
   * Settings are open, opened from a step that leads there: the tour shows nothing and takes no key meanwhile, and goes
   * on with the next step once they are closed. So with the panel of the conversations and the details of an event.
   */
  settingsOpen: boolean
  conversationsOpen: boolean
  editorOpen: boolean
  /** Puts a text into the input bar. */
  onDraft: (text: string) => void
  /** Tells which step is on screen, for what the button of Settings does there. */
  onStep: (step: Step) => void
  onEnd: () => void
}

/** What Tab can reach in it: not what is hidden, as the events of the calendar's column while it is folded. */
/** Not done yet, for something is missing: the answer ends with its question. */
const asksInWords = (text: string): boolean => /[?？]\s*$/.test(text.trim())

const controlsIn = (element: Element | null): HTMLElement[] =>
  element
    ? [element, ...element.querySelectorAll(CONTROLS)].filter(
        (one): one is HTMLElement =>
          one instanceof HTMLElement &&
          one.matches(`:is(${CONTROLS}):enabled, a[href], summary`) &&
          one.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true })
      )
    : []

/**
 * Shows a new user around: the part of the app a step is about is lit and everything else is dark, and a guide beside
 * it says what to do there, also aloud. The user does it for real; only the lit part takes clicks.
 */
export function Tour({
  guide,
  signedIn,
  signingIn,
  draft,
  processing,
  messages,
  voice,
  model,
  settingsOpen,
  conversationsOpen,
  editorOpen,
  onDraft,
  onStep,
  onEnd
}: TourProps): React.JSX.Element | null {
  const texts = useText()
  const t = texts.tour
  const lastAnswer = messages.findLast(({ sender }) => sender === 'assistant')
  const now: TourFacts = {
    signingIn,
    draft,
    processing,
    answers: messages.filter(({ sender }) => sender === 'assistant').length,
    sent: messages.filter(({ sender }) => sender === 'user').length,
    voice: voice.state,
    voiceError: voice.error,
    wakePhrase: voice.wakePhrase,
    wakeEnabled: voice.wakeEnabled,
    model,
    settingsOpen,
    conversationsOpen,
    editorOpen,
    awaitingReply:
      lastAnswer !== undefined &&
      ((lastAnswer.choices?.length ?? 0) > 0 ||
        (lastAnswer.pendingActionId !== undefined && !lastAnswer.actionResolved)),
    choosing: (lastAnswer?.choices?.length ?? 0) > 0,
    // A notice of the app has no kind: after a command, it says that it could not be sent.
    failed:
      lastAnswer !== undefined &&
      (lastAnswer.kind === undefined ||
        lastAnswer.kind === 'problem' ||
        lastAnswer.intent === 'CHAT' ||
        (lastAnswer.kind === 'attention' && !asksInWords(lastAnswer.text))),
    asking: lastAnswer?.kind === 'attention' && asksInWords(lastAnswer.text)
  }
  const paused = settingsOpen || conversationsOpen || editorOpen
  const steps = guide.steps
  const [{ at, atStart, finished }, setProgress] = useState(() => ({
    at: firstStep(steps, signedIn, now, { finished: new Set(), isShown }),
    atStart: now,
    finished: new Set<string>() as ReadonlySet<string>
  }))
  const [muted, setMuted] = useState(() => deviceSettings().speak === 'never')
  const step = steps[at]
  const { title, text, example, aloud } = step.guidance(texts, now, atStart)
  const usable = step.usable === true || step.done !== undefined
  const done = step.done?.(now, atStart) === true
  /** There is no need to do what the step asks: it is read and gone on from. */
  const canGoOn = !step.done || step.canGoOn?.(now) === true
  const isLast =
    nextStep(steps, at, now, { finished: new Set(finished).add(step.id), isShown }) === null
  const tourRef = useRef<HTMLDivElement>(null)
  const guideRef = useRef<HTMLDivElement>(null)
  const id = useId()

  /** The tour has switched the microphone on: it does not stay on behind the user's back. */
  function closeMicrophone(): void {
    if (step.usesMicrophone && !isMicOff(now)) voice.stop()
  }
  function end(): void {
    closeMicrophone()
    onEnd()
  }
  function goOn(wasDone: boolean): void {
    if (!wasDone) closeMicrophone()
    const nowFinished = wasDone ? new Set(finished).add(step.id) : finished
    const next = nextStep(steps, at, now, { finished: nowFinished, isShown })
    if (next === null) end()
    else setProgress({ at: next, atStart: now, finished: nowFinished })
  }

  const moveOn = useEffectEvent(() => goOn(true))
  useEffect(() => {
    if (!done) return undefined
    // Behind Settings there is nothing to see of it: the next step is ready once they are closed.
    const timer = setTimeout(() => moveOn(), paused ? 0 : MOVE_ON_MS)
    return () => clearTimeout(timer)
  }, [done, at, paused])

  useEffect(() => onStep(step), [onStep, step])

  useLayoutEffect(() => {
    if (paused) return undefined
    shownTarget(step.target)?.scrollIntoView({ block: 'nearest', behavior: smoothly() })
    return followTarget(tourRef.current!, guideRef.current!, step.target)
  }, [step, paused])

  useEffect(() => {
    if (paused || muted || !aloud) return undefined
    const recording = step.id === 'signIn' ? signInVoice() : undefined
    return sayAsGuide(text, defaultTtsService, { recording })
  }, [paused, muted, aloud, text, step])

  // The focus goes to what is to be used now, and comes back when that was switched off for a moment.
  const focusedAt = useRef(-1)
  useEffect(() => {
    if (paused) return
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
  }, [at, step, text, paused])

  /** The keyboard reaches no more than the mouse does: the guide, and the lit part when it is to be used. */
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (paused || event.isComposing) return
    const focused = document.activeElement as HTMLElement | null
    const lit = usable ? shownTarget(step.target) : null
    if (event.key === 'Escape') end()
    else if (event.key === 'Tab' && lit?.contains(focused) && focused?.matches(PARTED_FIELDS))
      return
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

  const toFill = step.fill && !processing && draft.trim() === '' ? example : undefined
  if (paused) return null
  return createPortal(
    <div
      ref={tourRef}
      className="tour"
      data-guide={guide.id}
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
            <i style={{ width: `${(100 * at) / Math.max(steps.length - 1, 1)}%` }} />
          </span>
          {step.later && (
            <button type="button" className="btn btn-sm" onClick={end}>
              {t.later}
            </button>
          )}
          {!canGoOn && (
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
          {canGoOn && !step.noNext && (
            <button
              type="button"
              className="btn btn-sm btn-primary tour-next"
              onClick={() => goOn(true)}
            >
              {step.later ? t.start : isLast ? t.finish : t.next}
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body
  )
}
