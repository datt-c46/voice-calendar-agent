import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { GUIDES, HELP_SECTIONS, type GuideId } from '../src/renderer/src/tour/guides'
import {
  firstStep,
  INPUT_BAR,
  LAST_ANSWER,
  nextStep,
  TOUR,
  type Step,
  type TourFacts
} from '../src/renderer/src/tour/steps'
import { LANGUAGES } from '../src/shared/i18n'
import { en } from '../src/shared/i18n/en'
import { vi } from '../src/shared/i18n/vi'
import { zh } from '../src/shared/i18n/zh'

const LANGS = { vi, en, zh }
const NOW: TourFacts = {
  signingIn: false,
  draft: '',
  processing: false,
  answers: 1,
  sent: 0,
  voice: 'idle',
  voiceError: null,
  wakePhrase: 'Chào trợ lý',
  wakeEnabled: false,
  model: null,
  settingsOpen: false,
  conversationsOpen: false,
  editorOpen: false,
  awaitingReply: false,
  choosing: false,
  failed: false,
  asking: false
}
const everywhere = { finished: new Set<string>(), isShown: (): boolean => true }
const ids = Object.keys(GUIDES) as GuideId[]

describe('the guides of Help', () => {
  it('are each in one section, all of them, and the tour is the first', () => {
    const listed = HELP_SECTIONS.flatMap(({ guides }) => guides)
    assert.deepEqual([...listed].sort(), [...ids].sort())
    assert.equal(new Set(listed).size, listed.length)
    assert.equal(listed[0], 'tour')
    assert.equal(GUIDES.tour, TOUR)
    // An advanced section of its own, about talking with the assistant back and forth.
    const advanced = HELP_SECTIONS.find(({ id }) => id === 'advanced')
    assert.ok(advanced && advanced.guides.includes('complete'))
  })

  it('have their own ids and steps of their own, and start with signing in', () => {
    for (const id of ids) {
      const { steps } = GUIDES[id]
      assert.equal(GUIDES[id].id, id)
      assert.equal(new Set(steps.map((step) => step.id)).size, steps.length, id)
      assert.equal(steps[0]?.id, 'signIn', id)
      // Its own steps are named after it; the others are steps of the tour, used again.
      for (const { id: step } of steps)
        assert.ok(step.startsWith(`${id}.`) || step in vi.tour.steps, step)
    }
  })

  it('begin at signing in while signed out, else at their first step after it', () => {
    for (const id of ids) {
      const { steps } = GUIDES[id]
      assert.equal(steps[firstStep(steps, false, NOW, everywhere)]?.id, 'signIn', id)
      const first = firstStep(steps, true, NOW, everywhere)
      assert.notEqual(steps[first]?.id, 'signIn', id)
    }
  })

  it('are written in all three languages, with a title, a text and a sentence where one is sent', () => {
    for (const [lang, t] of Object.entries(LANGS)) {
      for (const { id } of HELP_SECTIONS) assert.ok(t.help.sections[id].trim(), `${lang} ${id}`)
      for (const id of ids) {
        const { name, about } = t.help.guides[id]
        assert.ok(name.trim() && about.trim(), `${lang} ${id}`)
        for (const step of GUIDES[id].steps) {
          const said = step.guidance(t, NOW, NOW)
          assert.ok(said.title.trim() && said.text.trim(), `${lang} ${step.id}`)
          if (step.practice === 'say') {
            assert.ok(said.example?.trim(), `${lang} ${step.id} has no sentence`)
            assert.equal(said.aloud, true)
          }
        }
      }
    }
  })

  it('have the sentence sent from the input bar, and keep quiet while it is on its way', () => {
    const says = ids.flatMap((id) => GUIDES[id].steps.filter((step) => step.practice === 'say'))
    assert.ok(says.length >= 12)
    for (const step of says) {
      assert.deepEqual([step.target, step.fill, step.usable], [[INPUT_BAR], true, undefined])
      const before = { ...NOW, answers: 2 }
      assert.equal(step.done?.(before, before), false, step.id)
      assert.equal(step.done?.({ ...before, processing: true }, before), false, step.id)
      assert.equal(step.done?.({ ...before, answers: 3, sent: 1 }, before), true, step.id)
      // Signing in from the guide's first step brings a notice of the app, not an answer to the sentence.
      assert.equal(step.done?.({ ...before, answers: 3 }, before), false, step.id)
      // Not done, nor understood, or not sent at all: the user tries again.
      const failed = { ...before, answers: 3, sent: 1, failed: true }
      assert.equal(step.done?.(failed, before), false, step.id)
      assert.equal(step.done?.({ ...failed, answers: 5, sent: 2, failed: false }, before), true)
      for (const t of Object.values(LANGS)) {
        const { text } = step.guidance(t, NOW, NOW)
        assert.deepEqual(step.guidance(t, { ...NOW, processing: true }, NOW).aloud, false)
        const typed = step.guidance(t, { ...NOW, draft: 'x' }, NOW)
        assert.deepEqual(
          [typed.text, typed.example, typed.aloud],
          [t.help.practice.send, undefined, false]
        )
        const again = step.guidance(t, failed, before)
        assert.deepEqual([again.text, again.aloud], [t.help.practice.failed, true], step.id)
        assert.ok(again.example?.trim())
        // Something is missing: the assistant asks for it, and the user answers.
        const more = { ...before, answers: 3, sent: 1, asking: true }
        assert.equal(step.done?.(more, before), false, step.id)
        assert.equal(step.guidance(t, more, before).text, t.help.practice.more)
        // The notice of signing in is no failure of the sentence.
        assert.equal(step.guidance(t, { ...before, answers: 3, failed: true }, before).text, text)
        // The user may be talking: the guide only shows its text.
        const listening = step.guidance(t, { ...NOW, voice: 'listening' }, NOW)
        assert.deepEqual([listening.text, listening.aloud], [text, false])
      }
    }
  })

  it('wait for the yes to a new event said aloud, and only then', () => {
    const spoken = ids.flatMap((id) =>
      GUIDES[id].steps.flatMap((step, at, steps) =>
        step.asks === 'confirmSpoken' ? [`${steps[at - 1]?.id} ${step.id}`] : []
      )
    )
    // Each sentence that makes something new is followed by one.
    assert.deepEqual(spoken, [
      'create.say create.confirmSpoken',
      'change.create change.confirmSpoken',
      'many.say many.confirmSpoken',
      'repeat.say repeat.confirmSpoken',
      'complete.create complete.confirmSpoken'
    ])
    const steps = GUIDES.create.steps
    const said = steps.findIndex(({ id }) => id === 'create.say')
    // Typed, the event is written at once: nothing to confirm.
    assert.equal(steps[nextStep(steps, said, NOW, everywhere)!]?.id, 'create.answer')
    const asked = { ...NOW, answers: 2, awaitingReply: true }
    assert.equal(steps[nextStep(steps, said, asked, everywhere)!]?.id, 'create.confirmSpoken')
    const step = steps[said + 1]!
    assert.equal(step.done?.({ ...asked, answers: 3, awaitingReply: false }, asked), true)
    for (const t of Object.values(LANGS))
      assert.deepEqual(step.guidance(t, asked, asked), {
        title: t.help.practice.confirmTitle,
        text: t.help.practice.confirm,
        aloud: true
      })
  })

  it('have the question of the assistant answered in its message, and only when it asks one', () => {
    const steps: Step[] = GUIDES.change.steps.slice()
    const confirm = steps.findIndex(({ id }) => id === 'change.confirmMove')
    const step = steps[confirm]!
    assert.deepEqual([step.practice, step.target, step.usable], ['answer', [LAST_ANSWER], true])
    // Asked: the user answers it. Nothing asked: on to the next sentence.
    assert.equal(nextStep(steps, confirm - 1, { ...NOW, awaitingReply: true }, everywhere), confirm)
    assert.equal(steps[nextStep(steps, confirm - 1, NOW, everywhere)!]?.id, 'change.remove')
  })

  it('wait until the assistant asks nothing more, and say what to do when it asks which event', () => {
    const confirm = GUIDES.repeat.steps.find(({ id }) => id === 'repeat.confirm')!
    const choose = GUIDES.missingTime.steps.find(({ id }) => id === 'missingTime.choose')!
    const asked = { ...NOW, answers: 2, awaitingReply: true, choosing: true }
    // Which event: answered, and asked whether to do it; then done.
    const confirming = { ...asked, answers: 3, choosing: false }
    assert.equal(confirm.done?.(confirming, asked), false)
    assert.equal(confirm.done?.({ ...confirming, processing: true, answers: 4 }, asked), false)
    assert.equal(confirm.done?.({ ...NOW, answers: 4 }, asked), true)
    // The answer to the yes is that it could not be done: not done, and said so.
    const failed = { ...NOW, answers: 4, failed: true }
    assert.equal(confirm.done?.(failed, asked), false)
    for (const t of Object.values(LANGS)) {
      assert.equal(confirm.guidance(t, asked, asked).text, t.help.practice.choose)
      assert.equal(
        confirm.guidance(t, confirming, asked).text,
        t.help.guides.repeat.steps.confirm.text
      )
      assert.equal(confirm.guidance(t, failed, asked).text, t.help.practice.failed)
      // A time to pick is what that step is about; then, whether to book it.
      assert.equal(
        choose.guidance(t, asked, asked).text,
        t.help.guides.missingTime.steps.choose.text
      )
      assert.equal(choose.guidance(t, confirming, asked).text, t.help.practice.confirm)
      // Said aloud, the answer is heard: the guide keeps quiet.
      assert.equal(confirm.guidance(t, { ...asked, voice: 'listening' }, asked).aloud, false)
    }
  })

  it('let the event they made be opened at their end, as they say', () => {
    const step = GUIDES.complete.steps.at(-1)!
    assert.deepEqual(
      [step.id, step.target, step.usable, step.opens],
      ['complete.look', ['.agenda-panel'], true, 'editor']
    )
    assert.equal(step.canGoOn?.(NOW), true)
    assert.equal(step.done?.({ ...NOW, editorOpen: true }, NOW), true)
  })

  it('open Settings at the tab they are about, and the row to look at', () => {
    const opened = Object.fromEntries(
      ids.flatMap((id) =>
        GUIDES[id].steps.flatMap(({ opens }) => (typeof opens === 'object' ? [[id, opens]] : []))
      )
    )
    assert.deepEqual(opened, {
      model: { settings: 'ai', aiGuide: true },
      reader: { settings: 'speech', spot: 'reader' },
      microphone: { settings: 'microphone', spot: 'microphone-test' },
      google: { settings: 'calendar', spot: 'google' },
      language: { settings: 'general', spot: 'language' },
      appearance: { settings: 'appearance', spot: 'theme' },
      feedback: { settings: 'feedback' },
      tour: { settings: 'ai', aiGuide: true }
    })
    const step = GUIDES.reader.steps.at(-1)!
    assert.equal(step.done?.({ ...NOW, settingsOpen: true }, NOW), true)
    assert.deepEqual(step.target, ['.settings-open'])
  })
})

describe('the language asked for at the first start', () => {
  it('names every language with its country, in English and in its own words', () => {
    assert.deepEqual(
      LANGUAGES.map(({ id, english, country }) => [id, english, country]),
      [
        ['vi', 'Vietnamese', 'Vietnam'],
        ['en', 'English', 'United Kingdom'],
        ['zh', 'Chinese', 'China']
      ]
    )
    assert.deepEqual(
      LANGUAGES.map(({ name }) => name),
      ['Tiếng Việt', 'English', '中文']
    )
  })
})
