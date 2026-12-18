import type { Messages } from '../../../shared/i18n'
import { PROVIDERS } from '../../../shared/llmProviders'
import type { VadState } from '../hooks/useVoiceActivity'
import type { AnsweringModel } from '../utils/answeringModel'

/** What the steps follow in the app. */
export interface TourFacts {
  /** The browser is open for signing in. */
  signingIn: boolean
  /** The text in the input bar. */
  draft: string
  /** An answer is awaited. */
  processing: boolean
  /** How many answers are in the conversation. */
  answers: number
  voice: VadState
  /** Why the microphone does not work. */
  voiceError: string | null
  wakePhrase: string
  wakeEnabled: boolean
  /** The language model that answers; null until it is known. */
  model: AnsweringModel | null
  /** Settings are open over the app, and the tour waits behind them. */
  settingsOpen: boolean
}

export type StepId = keyof Messages['tour']['steps']

/** What the guide says at a step, which changes with what happens there. */
export interface Guidance {
  text: string
  /** A sentence for the user to say or to send. */
  example?: string
  /** Read aloud: not while the user is talking or the assistant answers. */
  aloud: boolean
}

export interface Step {
  id: StepId
  /** The part of the app it is about: the first of these that is on screen. Without one, the guide stands alone. */
  target?: readonly string[]
  /** The target can be used meanwhile; everything else cannot. */
  usable?: boolean
  /** What the user has to do for the next step; without it, they go on when they have read it. */
  done?: (now: TourFacts, atStart: TourFacts) => boolean
  /** With `done`: when this is so, there is no need to do it, and they may go on as after reading. */
  canGoOn?: (now: TourFacts) => boolean
  /** Left out when this is not so. */
  when?: (now: TourFacts, tour: TourSoFar) => boolean
  guidance: (t: Messages, now: TourFacts) => Guidance
}

/** What the order of the steps depends on besides the app. */
export interface TourSoFar {
  /** The steps that were done, not skipped. */
  finished: ReadonlySet<StepId>
  /** Whether something is on screen, by its selector. */
  isShown: (selector: string) => boolean
}

/** The first sample: a question, so that trying it changes nothing in the calendar. */
const SAMPLE = '.suggestion-chip'

const hasDraft = ({ draft }: TourFacts): boolean => draft.trim() !== ''
const answered = (now: TourFacts, atStart: TourFacts): boolean =>
  now.answers > atStart.answers && !now.processing

/** Nothing is taken as a command: the microphone is off, or waits for the wake phrase. */
export const isMicOff = ({ voice }: Pick<TourFacts, 'voice'>): boolean =>
  voice === 'idle' || voice === 'asleep'

const aloud = (text: string): Guidance => ({ text, aloud: true })
const silent = (text: string): Guidance => ({ text, aloud: false })

/**
 * The model that answers, by the name the user knows it by: the online service, or the SLM. null: none (yet), or the SLM
 * that was chosen cannot answer, as Ollama is not running.
 */
export function modelInUse({
  model
}: Pick<TourFacts, 'model'>): { kind: 'cloud' | 'local'; name: string } | null {
  if (model === null || model.kind === 'none') return null
  if (model.kind === 'local' && model.state === 'no-runtime') return null
  return model.kind === 'cloud'
    ? { kind: 'cloud', name: PROVIDERS[model.provider].name }
    : { kind: 'local', name: model.name }
}

function modelGuidance(t: Messages, now: TourFacts): Guidance {
  const { text, cloud, local, noRuntime } = t.tour.steps.model
  const { model } = now
  // Chosen, but it cannot answer: Settings show why, and how to start Ollama or choose Cloud instead.
  if (model?.kind === 'local' && model.state === 'no-runtime') return aloud(noRuntime(model.name))
  const inUse = modelInUse(now)
  if (inUse === null) return aloud(text)
  return aloud(inUse.kind === 'cloud' ? cloud(inUse.name) : local(inUse.name))
}

function speakGuidance(t: Messages, now: TourFacts): Guidance {
  const { mic } = t.tour.steps
  switch (now.voice) {
    case 'idle':
    case 'asleep':
      return aloud(mic.text)
    case 'initializing':
      return silent(mic.opening)
    case 'error':
      return silent(mic.failed(now.voiceError ?? t.mic.failed))
    case 'transcribing':
    case 'processing':
      return silent(mic.working)
    default:
      // Nothing was heard, or not understood: the microphone is still on.
      return { ...silent(now.voiceError ?? mic.say), example: t.samples.items[0] }
  }
}

/** The tour in its order. Which of the steps there are depends on the window and on what the user does. */
export const STEPS: readonly Step[] = [
  {
    id: 'signIn',
    target: ['.sign-in-actions', '.header-status'],
    usable: true,
    guidance: (t, { signingIn }) => {
      const { text, waiting } = t.tour.steps.signIn
      return signingIn ? silent(waiting) : aloud(text)
    }
  },
  { id: 'welcome', guidance: (t) => aloud(t.tour.steps.welcome.text) },
  {
    // Its button opens Settings on the AI tab with the guide to a model (App.tsx); the tour waits behind them, and
    // goes on with the next step once they are closed.
    id: 'model',
    target: ['.settings-open'],
    usable: true,
    done: ({ settingsOpen }) => settingsOpen,
    canGoOn: (now) => modelInUse(now) !== null,
    guidance: modelGuidance
  },
  {
    id: 'sample',
    target: [SAMPLE],
    when: (now) => !hasDraft(now),
    done: hasDraft,
    guidance: (t) => aloud(t.tour.steps.sample.text)
  },
  {
    // Instead of the steps around it: a small window has no room for the samples.
    id: 'write',
    target: ['.input-wrapper'],
    when: (_now, { isShown }) => !isShown(SAMPLE),
    done: answered,
    guidance: (t, now) => {
      const { write, send } = t.tour.steps
      if (now.processing) return silent(send.waiting)
      return hasDraft(now)
        ? silent(send.text)
        : { ...aloud(write.text), example: t.samples.items[0] }
    }
  },
  {
    id: 'send',
    target: ['.send-btn'],
    when: (now, { isShown }) => hasDraft(now) && isShown(SAMPLE),
    done: answered,
    guidance: (t, { processing }) => {
      const { text, waiting } = t.tour.steps.send
      return processing ? silent(waiting) : aloud(text)
    }
  },
  {
    id: 'answer',
    target: ['.chat-log > .chat-message.assistant:last-child .message-box'],
    when: (_now, { finished }) => finished.has('write') || finished.has('send'),
    guidance: (t) => aloud(t.tour.steps.answer.text)
  },
  { id: 'mic', target: ['.mic-btn'], done: answered, guidance: speakGuidance },
  {
    id: 'micOff',
    target: ['.mic-btn'],
    when: (now, { finished }) => finished.has('mic') && !isMicOff(now),
    done: isMicOff,
    guidance: (t) => aloud(t.tour.steps.micOff.text)
  },
  {
    id: 'wake',
    target: ['.wake-setting:has(:enabled)'],
    usable: true,
    guidance: (t, { wakeEnabled, wakePhrase }) => {
      const { text, on } = t.tour.steps.wake
      return aloud(wakeEnabled ? on(wakePhrase) : text(wakePhrase))
    }
  },
  {
    id: 'agenda',
    target: ['.agenda-panel'],
    guidance: (t) => aloud(t.tour.steps.agenda.text)
  },
  {
    id: 'conversations',
    target: ['.conversations-toggle'],
    guidance: (t) => aloud(t.tour.steps.conversations.text)
  },
  {
    id: 'settings',
    target: ['.settings-open'],
    usable: true,
    guidance: (t) => aloud(t.tour.steps.settings.text)
  }
]

export const stepAt = (id: StepId): number => STEPS.findIndex((step) => step.id === id)

/** The step after the one at `from`, or null at the end. Without its target on screen there is nothing to show. */
export function nextStep(from: number, now: TourFacts, tour: TourSoFar): number | null {
  const next = STEPS.findIndex(
    ({ when, target }, index) =>
      index > from && when?.(now, tour) !== false && (!target || target.some(tour.isShown))
  )
  return next < 0 ? null : next
}
