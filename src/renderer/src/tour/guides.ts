import type { Messages } from '../../../shared/i18n'
import type { SettingsTab } from '../components/settings/TabIcon'
import {
  aloud,
  answered,
  failedHere,
  hasDraft,
  INPUT_BAR,
  isMicOff,
  LAST_ANSWER,
  sentAndAnswered,
  silent,
  TOUR,
  tourStepOf,
  type Guidance,
  type Guide,
  type Step,
  type TourFacts
} from './steps'

/**
 * The guides of Help: each leads the user through one thing in the real app, with the same light and guide as the tour
 * for new users. The sentences they offer are those of docs/demo-scenarios.md, tried on a real server; `pnpm help:check`
 * sends all of them, in each language, in the order of their guides.
 */

type HelpGuides = Messages['help']['guides']
export type GuideId = keyof HelpGuides
type Texts = { title: string; text: string }
type Sentence = Texts & { example: string }

/** Signing in comes first while signed out: nothing of a guide can be done before. */
const SIGN_IN = tourStepOf('signIn')

/**
 * The user sends a sentence: the example, offered to put into the input bar, or their own. It is done once the assistant
 * did it; when it could not, the user tries again (or skips the step). The guide says nothing aloud while the microphone
 * is on: what the user says then would not be heard over it.
 */
function say(id: string, texts: (t: Messages) => Sentence): Step {
  return {
    id,
    practice: 'say',
    target: [INPUT_BAR],
    fill: true,
    done: (now, atStart) => sentAndAnswered(now, atStart) && !now.failed && !now.asking,
    guidance: (t, now, atStart) => {
      const { title, text, example } = texts(t)
      if (now.processing) return { title, ...silent(t.help.practice.waiting) }
      if (hasDraft(now)) return { title, ...silent(t.help.practice.send) }
      const asked = sentAndAnswered(now, atStart) && now.asking
      const said = failedHere(now, atStart)
        ? t.help.practice.failed
        : asked
          ? t.help.practice.more
          : text
      return { title, ...(isMicOff(now) ? aloud(said) : silent(said)), example }
    }
  }
}

/**
 * The assistant asked something (a time, which one, whether to do it): the user answers it in its message, and what it
 * asks next, until it asks nothing more. `ask` is what this step is about: a choice, or a yes to what it will do.
 */
function answer(id: string, ask: NonNullable<Step['asks']>, texts: (t: Messages) => Texts): Step {
  return {
    id,
    practice: 'answer',
    asks: ask,
    target: [LAST_ANSWER],
    usable: true,
    // Nothing asked (asking before a change is switched off, or the sentence was typed): nothing to answer.
    when: (now) => now.awaitingReply,
    done: (now, atStart) =>
      answered(now, atStart) && !now.awaitingReply && !now.failed && !now.asking,
    guidance: (t, now, atStart) => {
      const { title, text } = texts(t)
      const said = (what: string): Guidance => ({
        title,
        ...(isMicOff(now) ? aloud(what) : silent(what))
      })
      if (now.processing) return { title, ...silent(t.help.practice.waiting) }
      // An answer by a button sends no message: what came after it is the answer to it.
      if (answered(now, atStart) && now.failed) return said(t.help.practice.failed)
      if (answered(now, atStart) && now.asking) return said(t.help.practice.more)
      // Which event is meant, asked before what was to be done.
      if (ask !== 'choose' && now.choosing) return said(t.help.practice.choose)
      // The choice is made; now it asks whether to do it.
      if (ask === 'choose' && !now.choosing && answered(now, atStart))
        return said(t.help.practice.confirm)
      return said(text)
    }
  }
}

/**
 * After a sentence said aloud that makes something new: the assistant reads it back and waits for a yes before it writes
 * it. A typed one is written at once, and this step is left out.
 */
const confirmSpoken = (id: string): Step =>
  answer(id, 'confirmSpoken', (t) => ({
    title: t.help.practice.confirmTitle,
    text: t.help.practice.confirm
  }))

/** What the assistant answered, explained. */
function reply(id: string, texts: (t: Messages) => Texts): Step {
  return { id, target: [LAST_ANSWER], guidance: (t) => ({ ...texts(t), aloud: true }) }
}

function look(id: string, target: string, texts: (t: Messages) => Texts): Step {
  return { id, target: [target], guidance: (t) => ({ ...texts(t), aloud: true }) }
}

/** Opens Settings at a tab, and shows a row of it first: the guide ends there. */
function settings(
  id: string,
  tab: SettingsTab,
  spot: string | undefined,
  texts: (t: Messages) => Texts
): Step {
  return {
    id,
    target: ['.settings-open'],
    usable: true,
    opens: { settings: tab, ...(spot ? { spot } : {}) },
    done: ({ settingsOpen }: TourFacts) => settingsOpen,
    guidance: (t) => ({ ...texts(t), aloud: true })
  }
}

const g = (t: Messages): HelpGuides => t.help.guides

/** The guides, by their ids. */
export const GUIDES: Readonly<Record<GuideId, Guide>> = {
  tour: TOUR,
  model: { id: 'model', steps: [SIGN_IN, tourStepOf('model')] },
  create: {
    id: 'create',
    steps: [
      SIGN_IN,
      say('create.say', (t) => g(t).create.steps.say),
      confirmSpoken('create.confirmSpoken'),
      reply('create.answer', (t) => g(t).create.steps.answer),
      look('create.agenda', '.agenda-panel', (t) => g(t).create.steps.agenda)
    ]
  },
  missingTime: {
    id: 'missingTime',
    steps: [
      SIGN_IN,
      say('missingTime.say', (t) => g(t).missingTime.steps.say),
      answer('missingTime.choose', 'choose', (t) => g(t).missingTime.steps.choose),
      reply('missingTime.answer', (t) => g(t).missingTime.steps.answer)
    ]
  },
  ask: {
    id: 'ask',
    steps: [
      SIGN_IN,
      say('ask.day', (t) => g(t).ask.steps.day),
      reply('ask.dayAnswer', (t) => g(t).ask.steps.dayAnswer),
      say('ask.free', (t) => g(t).ask.steps.free),
      reply('ask.freeAnswer', (t) => g(t).ask.steps.freeAnswer)
    ]
  },
  change: {
    id: 'change',
    steps: [
      SIGN_IN,
      say('change.create', (t) => g(t).change.steps.create),
      confirmSpoken('change.confirmSpoken'),
      say('change.move', (t) => g(t).change.steps.move),
      answer('change.confirmMove', 'confirm', (t) => g(t).change.steps.confirmMove),
      say('change.remove', (t) => g(t).change.steps.remove),
      answer('change.confirmRemove', 'confirm', (t) => g(t).change.steps.confirmRemove),
      reply('change.done', (t) => g(t).change.steps.done)
    ]
  },
  details: {
    id: 'details',
    steps: [
      SIGN_IN,
      {
        id: 'details.open',
        target: ['.agenda-panel'],
        usable: true,
        opens: 'editor',
        done: ({ editorOpen }) => editorOpen,
        guidance: (t) => ({ ...g(t).details.steps.open, aloud: true })
      }
    ]
  },
  speak: { id: 'speak', steps: [SIGN_IN, tourStepOf('mic'), tourStepOf('micOff')] },
  wake: { id: 'wake', steps: [SIGN_IN, tourStepOf('wake')] },
  reader: {
    id: 'reader',
    steps: [SIGN_IN, settings('reader.open', 'speech', 'reader', (t) => g(t).reader.steps.open)]
  },
  microphone: {
    id: 'microphone',
    steps: [
      SIGN_IN,
      settings(
        'microphone.open',
        'microphone',
        'microphone-test',
        (t) => g(t).microphone.steps.open
      )
    ]
  },
  conversations: {
    id: 'conversations',
    steps: [
      SIGN_IN,
      {
        id: 'conversations.open',
        target: ['.conversations-toggle'],
        usable: true,
        opens: 'conversations',
        done: ({ conversationsOpen }) => conversationsOpen,
        guidance: (t) => ({ ...g(t).conversations.steps.open, aloud: true })
      }
    ]
  },
  google: {
    id: 'google',
    steps: [SIGN_IN, settings('google.open', 'calendar', 'google', (t) => g(t).google.steps.open)]
  },
  language: {
    id: 'language',
    steps: [
      SIGN_IN,
      settings('language.open', 'general', 'language', (t) => g(t).language.steps.open)
    ]
  },
  appearance: {
    id: 'appearance',
    steps: [
      SIGN_IN,
      settings('appearance.open', 'appearance', 'theme', (t) => g(t).appearance.steps.open)
    ]
  },
  feedback: {
    id: 'feedback',
    steps: [
      SIGN_IN,
      settings('feedback.open', 'feedback', undefined, (t) => g(t).feedback.steps.open)
    ]
  },
  many: {
    id: 'many',
    steps: [
      SIGN_IN,
      say('many.say', (t) => g(t).many.steps.say),
      confirmSpoken('many.confirmSpoken'),
      reply('many.answer', (t) => g(t).many.steps.answer),
      say('many.both', (t) => g(t).many.steps.both),
      // The two were made a moment ago: the change is made at once, as it seems.
      answer('many.confirmBoth', 'confirmMaybe', (t) => g(t).complete.steps.confirmPlace),
      reply('many.bothAnswer', (t) => g(t).many.steps.bothAnswer)
    ]
  },
  repeat: {
    id: 'repeat',
    steps: [
      SIGN_IN,
      say('repeat.say', (t) => g(t).repeat.steps.say),
      confirmSpoken('repeat.confirmSpoken'),
      say('repeat.limit', (t) => g(t).repeat.steps.limit),
      answer('repeat.confirm', 'confirm', (t) => g(t).repeat.steps.confirm),
      reply('repeat.done', (t) => g(t).repeat.steps.done)
    ]
  },
  complete: {
    id: 'complete',
    steps: [
      SIGN_IN,
      say('complete.create', (t) => g(t).complete.steps.create),
      confirmSpoken('complete.confirmSpoken'),
      say('complete.place', (t) => g(t).complete.steps.place),
      answer('complete.confirmPlace', 'confirm', (t) => g(t).complete.steps.confirmPlace),
      say('complete.remind', (t) => g(t).complete.steps.remind),
      answer('complete.confirmRemind', 'confirm', (t) => g(t).complete.steps.confirmRemind),
      say('complete.note', (t) => g(t).complete.steps.note),
      answer('complete.confirmNote', 'confirm', (t) => g(t).complete.steps.confirmNote),
      {
        // The event can be opened from here, as the guide says.
        ...look('complete.look', '.agenda-panel', (t) => g(t).complete.steps.look),
        usable: true,
        opens: 'editor',
        done: ({ editorOpen }) => editorOpen,
        canGoOn: () => true
      }
    ]
  }
}

/** The sections of Help, in their order, with their guides. */
export const HELP_SECTIONS: ReadonlyArray<{
  id: keyof Messages['help']['sections']
  guides: readonly GuideId[]
}> = [
  { id: 'start', guides: ['tour', 'model'] },
  { id: 'calendar', guides: ['create', 'missingTime', 'ask', 'change', 'details'] },
  { id: 'voice', guides: ['speak', 'wake', 'reader', 'microphone'] },
  { id: 'chats', guides: ['conversations'] },
  { id: 'settings', guides: ['google', 'language', 'appearance', 'feedback'] },
  { id: 'advanced', guides: ['many', 'repeat', 'complete'] }
]
