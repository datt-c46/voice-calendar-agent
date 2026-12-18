import type { Messages } from '../../../shared/i18n'
import { PROVIDERS } from '../../../shared/llmProviders'
import type { SettingsTab } from '../components/settings/TabIcon'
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
  /** How many messages the user sent in it (typed, said, or a choice clicked). */
  sent: number
  voice: VadState
  /** Why the microphone does not work. */
  voiceError: string | null
  wakePhrase: string
  wakeEnabled: boolean
  /** The language model that answers; null until it is known. */
  model: AnsweringModel | null
  /** Settings are open over the app, and the tour waits behind them. */
  settingsOpen: boolean
  /** The panel of the conversations is open, and a guide that led there waits behind it. */
  conversationsOpen: boolean
  /** The details of an event are open, and a guide that led there waits behind them. */
  editorOpen: boolean
  /** The latest answer asks the user something: a choice, or whether to do what it says. */
  awaitingReply: boolean
  /** The latest answer offers choices to click (a time, which event). */
  choosing: boolean
  /**
   * The latest answer is no success: an error, a sentence not understood, nothing done (no such event), or a notice of
   * the app that the command could not be sent; small talk too, for nothing was done.
   */
  failed: boolean
  /** The latest answer asks for one more thing in words (which place?), with nothing to click to answer it. */
  asking: boolean
}

/** The steps of the tour for new users; those of the guides of Help are `<guide>.<step>` (guides.ts). */
export type StepId = keyof Messages['tour']['steps']

/** What the guide says at a step, which changes with what happens there. */
export interface Guidance {
  title: string
  text: string
  /** A sentence for the user to say or to send. */
  example?: string
  /** Read aloud: not while the user is talking or the assistant answers. */
  aloud: boolean
}

/** What the target of a step opens, over the app: the guide waits behind it. */
export type Opens =
  | {
      /** Settings, at this tab. */
      settings: SettingsTab
      /** The AI tab with its guide to a model. */
      aiGuide?: boolean
      /** The row of that tab to show first (`data-spot` of a settings row). */
      spot?: string
    }
  | 'conversations'
  | 'editor'

export interface Step {
  id: string
  /** The part of the app it is about: the first of these that is on screen. Without one, the guide stands alone. */
  target?: readonly string[]
  /** The target can be used meanwhile; everything else cannot. */
  usable?: boolean
  /** Offers to put the example into the input bar while it is empty. */
  fill?: boolean
  /** Has no button to go on: what the user does there takes the guide on (signing in). */
  noNext?: boolean
  /** Can be put off: the guide closes, to be found again in Help. */
  later?: boolean
  /** May switch the microphone on, which is switched off again when the user leaves the step without finishing it. */
  usesMicrophone?: boolean
  opens?: Opens
  /** A sentence of a guide of Help to send, or an answer to the assistant's question (`pnpm help:check`). */
  practice?: 'say' | 'answer'
  /**
   * With `practice: 'answer'`, what the assistant asks there: a choice, a yes to what it will do, a yes it asks only for
   * what was said aloud (a new event: typed, it is written at once), or a yes it may not ask (a change to the events it
   * has just made, done at once).
   */
  asks?: 'choose' | 'confirm' | 'confirmSpoken' | 'confirmMaybe'
  /** What the user has to do for the next step; without it, they go on when they have read it. */
  done?: (now: TourFacts, atStart: TourFacts) => boolean
  /** With `done`: when this is so, there is no need to do it, and they may go on as after reading. */
  canGoOn?: (now: TourFacts) => boolean
  /** Left out when this is not so. */
  when?: (now: TourFacts, tour: TourSoFar) => boolean
  /** `atStart`: the facts when the step began. */
  guidance: (t: Messages, now: TourFacts, atStart: TourFacts) => Guidance
}

/** A list of steps to go through, the tour for new users or a guide of Help. */
export interface Guide {
  id: string
  steps: readonly Step[]
}

/** What the order of the steps depends on besides the app. */
export interface TourSoFar {
  /** The steps that were done, not skipped. */
  finished: ReadonlySet<string>
  /** Whether something is on screen, by its selector. */
  isShown: (selector: string) => boolean
}

/** The first sample: a question, so that trying it changes nothing in the calendar. */
const SAMPLE = '.suggestion-chip'
/** The latest answer of the assistant, with what can be clicked in it (its choices, its buttons to confirm). */
export const LAST_ANSWER = '.chat-log > .chat-message.assistant:last-child .message-box'
export const INPUT_BAR = '.input-wrapper'
export const WAKE_SETTING = '.wake-setting:has(:enabled)'

export const hasDraft = ({ draft }: TourFacts): boolean => draft.trim() !== ''
/** A new answer is in: of the assistant to the user, or a notice of the app (signed in). */
export const answered = (now: TourFacts, atStart: TourFacts): boolean =>
  now.answers > atStart.answers && !now.processing
/** The user sent something, and the assistant answered: not just a notice of the app, such as the one of signing in. */
export const sentAndAnswered = (now: TourFacts, atStart: TourFacts): boolean =>
  now.sent > atStart.sent && answered(now, atStart)
/** What the user sent at this step did not work: the answer to it is no success (not the notice of signing in). */
export const failedHere = (now: TourFacts, atStart: TourFacts): boolean =>
  sentAndAnswered(now, atStart) && now.failed

/** Nothing is taken as a command: the microphone is off, or waits for the wake phrase. */
export const isMicOff = ({ voice }: Pick<TourFacts, 'voice'>): boolean =>
  voice === 'idle' || voice === 'asleep'

type Said = Omit<Guidance, 'title'>
export const aloud = (text: string): Said => ({ text, aloud: true })
export const silent = (text: string): Said => ({ text, aloud: false })

/** A step of the tour, titled by its id. */
const tourStep = (
  step: Omit<Step, 'id' | 'guidance'> & {
    id: StepId
    guidance: (t: Messages, now: TourFacts) => Said
  }
): Step => ({
  ...step,
  guidance: (t, now) => ({ title: t.tour.steps[step.id].title, ...step.guidance(t, now) })
})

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

function modelGuidance(t: Messages, now: TourFacts): Said {
  const { text, cloud, local, noRuntime } = t.tour.steps.model
  const { model } = now
  // Chosen, but it cannot answer: Settings show why, and how to start Ollama or choose Cloud instead.
  if (model?.kind === 'local' && model.state === 'no-runtime') return aloud(noRuntime(model.name))
  const inUse = modelInUse(now)
  if (inUse === null) return aloud(text)
  return aloud(inUse.kind === 'cloud' ? cloud(inUse.name) : local(inUse.name))
}

function speakGuidance(t: Messages, now: TourFacts): Said {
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
const TOUR_STEPS: readonly Step[] = [
  tourStep({
    id: 'signIn',
    target: ['.sign-in-actions', '.header-status'],
    usable: true,
    noNext: true,
    guidance: (t, { signingIn }) => {
      const { text, waiting } = t.tour.steps.signIn
      return signingIn ? silent(waiting) : aloud(text)
    }
  }),
  tourStep({ id: 'welcome', later: true, guidance: (t) => aloud(t.tour.steps.welcome.text) }),
  tourStep({
    // Its button opens Settings on the AI tab with the guide to a model (App.tsx); the tour waits behind them, and
    // goes on with the next step once they are closed.
    id: 'model',
    target: ['.settings-open'],
    usable: true,
    opens: { settings: 'ai', aiGuide: true },
    done: ({ settingsOpen }) => settingsOpen,
    canGoOn: (now) => modelInUse(now) !== null,
    guidance: modelGuidance
  }),
  tourStep({
    id: 'sample',
    target: [SAMPLE],
    when: (now) => !hasDraft(now),
    done: hasDraft,
    guidance: (t) => aloud(t.tour.steps.sample.text)
  }),
  tourStep({
    // Instead of the steps around it: a small window has no room for the samples.
    id: 'write',
    target: ['.input-wrapper'],
    fill: true,
    when: (_now, { isShown }) => !isShown(SAMPLE),
    done: sentAndAnswered,
    guidance: (t, now) => {
      const { write, send } = t.tour.steps
      if (now.processing) return silent(send.waiting)
      return hasDraft(now)
        ? silent(send.text)
        : { ...aloud(write.text), example: t.samples.items[0] }
    }
  }),
  tourStep({
    id: 'send',
    target: ['.send-btn'],
    when: (now, { isShown }) => hasDraft(now) && isShown(SAMPLE),
    done: sentAndAnswered,
    guidance: (t, { processing }) => {
      const { text, waiting } = t.tour.steps.send
      return processing ? silent(waiting) : aloud(text)
    }
  }),
  tourStep({
    id: 'answer',
    target: [LAST_ANSWER],
    when: (_now, { finished }) => finished.has('write') || finished.has('send'),
    guidance: (t) => aloud(t.tour.steps.answer.text)
  }),
  tourStep({
    id: 'mic',
    target: ['.mic-btn'],
    usesMicrophone: true,
    done: sentAndAnswered,
    guidance: speakGuidance
  }),
  tourStep({
    id: 'micOff',
    target: ['.mic-btn'],
    usesMicrophone: true,
    when: (now, { finished }) => finished.has('mic') && !isMicOff(now),
    done: isMicOff,
    guidance: (t) => aloud(t.tour.steps.micOff.text)
  }),
  tourStep({
    id: 'wake',
    target: [WAKE_SETTING],
    usable: true,
    guidance: (t, { wakeEnabled, wakePhrase }) => {
      const { text, on } = t.tour.steps.wake
      return aloud(wakeEnabled ? on(wakePhrase) : text(wakePhrase))
    }
  }),
  tourStep({
    id: 'agenda',
    target: ['.agenda-panel'],
    guidance: (t) => aloud(t.tour.steps.agenda.text)
  }),
  tourStep({
    id: 'conversations',
    target: ['.conversations-toggle'],
    guidance: (t) => aloud(t.tour.steps.conversations.text)
  }),
  tourStep({
    id: 'settings',
    target: ['.settings-open'],
    usable: true,
    guidance: (t) => aloud(t.tour.steps.settings.text)
  })
]

/** The tour for new users. */
export const TOUR: Guide = { id: 'tour', steps: TOUR_STEPS }
export const STEPS = TOUR_STEPS
export const stepAt = (id: StepId): number => STEPS.findIndex((step) => step.id === id)

/** A step of the tour, to be used again in a guide of Help. */
export function tourStepOf(id: StepId): Step {
  const step = TOUR_STEPS.find((one) => one.id === id)
  if (!step) throw new Error(`no step ${id}`)
  return step
}

/** The step after the one at `from`, or null at the end. Without its target on screen there is nothing to show. */
export function nextStep(
  steps: readonly Step[],
  from: number,
  now: TourFacts,
  tour: TourSoFar
): number | null {
  const next = steps.findIndex(
    ({ when, target }, index) =>
      index > from && when?.(now, tour) !== false && (!target || target.some(tour.isShown))
  )
  return next < 0 ? null : next
}

/** Where a guide starts: at signing in while signed out, else at the first step after it that can be shown. */
export function firstStep(
  steps: readonly Step[],
  signedIn: boolean,
  now: TourFacts,
  tour: TourSoFar
): number {
  const signIn = steps.findIndex(({ id }) => id === 'signIn')
  if (!signedIn && signIn >= 0) return signIn
  return nextStep(steps, signIn, now, tour) ?? Math.min(signIn + 1, steps.length - 1)
}
