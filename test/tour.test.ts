import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it, mock } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import type { VadState } from '../src/renderer/src/hooks/useVoiceActivity'
import type { TTSState, TTSStatus } from '../src/renderer/src/services/tts/types'
import { sayAsGuide } from '../src/renderer/src/tour/guideVoice'
import { litBox, placeGuide, type Box, type Size } from '../src/renderer/src/tour/place'
import {
  modelInUse,
  nextStep,
  stepAt,
  STEPS,
  type Guidance,
  type StepId,
  type TourFacts
} from '../src/renderer/src/tour/steps'
import type { AnsweringModel } from '../src/renderer/src/utils/answeringModel'
import { DEFAULT_DEVICE_SETTINGS } from '../src/renderer/src/utils/deviceSettings'
import { en } from '../src/shared/i18n/en'
import { vi, type Messages } from '../src/shared/i18n/vi'
import { zh } from '../src/shared/i18n/zh'
import { DEFAULT_WAKE_PHRASES } from '../src/shared/wakePhrase'

const TEXTS = { vi, en, zh }
const LANGS = Object.values(TEXTS)
const START: TourFacts = {
  signingIn: false,
  draft: '',
  processing: false,
  answers: 1,
  sent: 0,
  voice: 'idle',
  voiceError: null,
  wakePhrase: DEFAULT_WAKE_PHRASES.vi,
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
const CLOUD: AnsweringModel = { kind: 'cloud', name: 'gemini-2.5-flash', provider: 'gemini' }
const LOCAL: AnsweringModel = { kind: 'local', name: 'Qwen3.5 4B', state: 'ready' }

describe('the way through the tour', () => {
  const SAMPLE = '.suggestion-chip'

  /**
   * The steps of a user who does all that is asked for, but for what they skip; where there is no need to do it, they
   * go on as after reading.
   */
  function walk({
    draft = '',
    hidden = [],
    skipped = [],
    model = null
  }: {
    draft?: string
    hidden?: readonly string[]
    skipped?: readonly StepId[]
    model?: AnsweringModel | null
  } = {}): string[] {
    const path: string[] = []
    const finished = new Set<string>()
    const isShown = (selector: string): boolean => !hidden.includes(selector)
    let now: TourFacts = { ...START, draft, model }
    for (let at: number | null = stepAt('welcome'); at !== null;) {
      const { id, done, canGoOn } = STEPS[at]
      path.push(id)
      const skips = (skipped as readonly string[]).includes(id)
      if (!skips && canGoOn?.(now)) finished.add(id)
      else if (!skips) {
        const before = now
        if (id === 'model') now = { ...now, settingsOpen: true }
        if (id === 'sample') now = { ...now, draft: vi.samples.items[0] }
        const asked = { answers: now.answers + 1, sent: now.sent + 1 }
        if (id === 'write' || id === 'send') now = { ...now, draft: '', ...asked }
        if (id === 'mic') now = { ...now, voice: 'listening', ...asked }
        if (id === 'micOff') now = { ...now, voice: 'idle' }
        if (done) assert.equal(done(before, before), false, `${id} is done before it begins`)
        if (done) assert.equal(done(now, before), true, `${id} is not done`)
        finished.add(id)
      }
      at = nextStep(STEPS, at, now, { finished, isShown })
      // What was opened for a step is closed before the next one shows.
      now = { ...now, settingsOpen: false }
    }
    return path
  }

  it('leads from the choice of the AI to a sample, the answer, the microphone and on to the settings', () => {
    const path: StepId[] = [
      'welcome',
      'model',
      'sample',
      'send',
      'answer',
      'mic',
      'micOff',
      'wake',
      'agenda',
      'conversations',
      'settings'
    ]
    // Without a model the user goes to Settings for one; with one they may just go on.
    for (const model of [null, { kind: 'none' } as const, CLOUD, LOCAL])
      assert.deepEqual(walk({ model }), path, JSON.stringify(model))
    assert.deepEqual(walk({ skipped: ['model'] }), path)
  })

  it('has the AI chosen in Settings, and waits behind them until they are closed', () => {
    const { done, canGoOn, target, usable } = STEPS[stepAt('model')]
    assert.deepEqual([target, usable], [['.settings-open'], true])
    // Opening Settings is all it takes; behind them the next step is made ready, to be shown once they are closed.
    assert.equal(done?.(START, START), false)
    assert.equal(done?.({ ...START, settingsOpen: true }, START), true)
    const isShown = (): boolean => true
    const behind = { ...START, settingsOpen: true }
    assert.equal(
      nextStep(STEPS, stepAt('model'), behind, { finished: new Set(['model']), isShown }),
      stepAt('sample')
    )
    // To be skipped while there is no model, or not known yet; with one it is only read.
    assert.deepEqual(
      [null, { kind: 'none' } as const, CLOUD, LOCAL].map((model) =>
        canGoOn?.({ ...START, model })
      ),
      [false, false, true, true]
    )
  })

  it('has the sentence typed where a small window has no room for the samples', () => {
    const path = walk({ hidden: [SAMPLE] })
    assert.deepEqual(path.slice(0, 5), ['welcome', 'model', 'write', 'answer', 'mic'])
  })

  it('leaves out what is not on screen', () => {
    const path = walk({ hidden: ['.wake-setting:has(:enabled)', '.agenda-panel'] })
    assert.deepEqual(path.slice(-3), ['micOff', 'conversations', 'settings'])
    // The list is behind its button in the header: without the button there is nothing to show.
    assert.ok(!walk({ hidden: ['.conversations-toggle'] }).includes('conversations'))
    // The AI is chosen with the same button as the last step's.
    const withoutSettings = walk({ hidden: ['.settings-open'] })
    assert.deepEqual(withoutSettings.slice(0, 2), ['welcome', 'sample'])
    assert.deepEqual(withoutSettings.slice(-2), ['agenda', 'conversations'])
  })

  it('does not go on about what the user has skipped', () => {
    assert.deepEqual(walk({ skipped: ['sample', 'mic'] }).slice(0, 5), [
      'welcome',
      'model',
      'sample',
      'mic',
      'wake'
    ])
    // The text is still in the field, but to send it is what was skipped.
    const path = walk({ hidden: [SAMPLE], skipped: ['write'], draft: 'họp' })
    assert.deepEqual(path.slice(0, 4), ['welcome', 'model', 'write', 'mic'])
  })

  it('goes on with a text that is in the field already', () => {
    assert.deepEqual(walk({ draft: 'họp' }).slice(0, 4), ['welcome', 'model', 'send', 'answer'])
  })

  it('waits for the answer itself, not for the question on its way', () => {
    for (const id of ['write', 'send', 'mic'] as const) {
      const { done } = STEPS[stepAt(id)]
      assert.equal(done?.({ ...START, processing: true }, START), false, id)
      assert.equal(done?.({ ...START, processing: true, answers: 2, sent: 1 }, START), false, id)
      assert.equal(done?.({ ...START, answers: 2, sent: 1 }, START), true, id)
      // A notice of the app (signed in) is no answer to anything the user did.
      assert.equal(done?.({ ...START, answers: 2 }, START), false, id)
    }
  })

  it('takes a microphone that waits for the wake phrase for switched off', () => {
    const { done } = STEPS[stepAt('micOff')]
    const isDone = (voice: VadState): boolean | undefined => done?.({ ...START, voice }, START)
    assert.deepEqual(
      [isDone('idle'), isDone('asleep'), isDone('listening'), isDone('speaking-assistant')],
      [true, true, false, false]
    )
  })

  it('opens by itself for somebody who has not seen it', () => {
    assert.equal(DEFAULT_DEVICE_SETTINGS.tourSeen, false)
  })
})

describe('what the guide says', () => {
  const at = (id: StepId, t: Messages, now: Partial<TourFacts> = {}): Guidance =>
    STEPS[stepAt(id)].guidance(t, { ...START, ...now }, START)
  /** What it says, without the title of the step. */
  const said = (id: StepId, t: Messages, now: Partial<TourFacts> = {}): Omit<Guidance, 'title'> => {
    const { title, ...rest } = at(id, t, now)
    assert.equal(title, t.tour.steps[id].title)
    return rest
  }

  it('keeps quiet while the user is to talk and while the assistant works', () => {
    const states: VadState[] = [
      'initializing',
      'listening',
      'speaking',
      'speech-ended',
      'transcribing',
      'processing',
      'speaking-assistant',
      'success',
      'error'
    ]
    for (const t of LANGS) {
      for (const voice of states) assert.equal(at('mic', t, { voice }).aloud, false, voice)
      for (const voice of ['idle', 'asleep'] as const)
        assert.equal(at('mic', t, { voice }).aloud, true, voice)
      for (const id of ['write', 'send'] as const)
        assert.equal(at(id, t, { processing: true }).aloud, false, id)
    }
  })

  it('gives a sentence to say while the microphone is on, and one to type', () => {
    for (const t of LANGS) {
      const [sample] = t.samples.items
      assert.deepEqual(said('mic', t, { voice: 'listening' }), {
        text: t.tour.steps.mic.say,
        example: sample,
        aloud: false
      })
      assert.equal(at('mic', t).example, undefined)
      assert.equal(at('write', t).example, sample)
      assert.equal(at('write', t, { draft: sample }).example, undefined)
      // The same one that is lit in a wide window, whoever answers.
      assert.equal(t.samples.llmItems[0], sample)
    }
  })

  it('says why the microphone does not work, or that nothing was understood', () => {
    const reason = 'Không tìm thấy micro.'
    assert.match(
      at('mic', vi, { voice: 'error', voiceError: reason }).text,
      /^Không tìm thấy micro/
    )
    for (const t of LANGS)
      assert.ok(at('mic', t, { voice: 'error' }).text.startsWith(t.mic.failed), t.locale)
    const heardNothing = at('mic', vi, { voice: 'listening', voiceError: 'Không nghe rõ.' })
    assert.deepEqual(
      [heardNothing.text, heardNothing.example],
      ['Không nghe rõ.', vi.samples.items[0]]
    )
  })

  it('names the tabs, the button and the wake phrase as the app writes them', () => {
    for (const lang of ['vi', 'en', 'zh'] as const) {
      const t = TEXTS[lang]
      const wakePhrase = DEFAULT_WAKE_PHRASES[lang]
      const named: [Guidance, string][] = [
        [at('answer', t), t.settings.tabs.speech],
        [at('settings', t), t.settings.tabs.general],
        [at('write', t), t.input.send],
        [at('send', t, { draft: 'x' }), t.input.send],
        [at('wake', t, { wakePhrase }), wakePhrase],
        [at('wake', t, { wakePhrase, wakeEnabled: true }), wakePhrase]
      ]
      for (const [{ text }, name] of named) assert.ok(text.includes(name), `${text} / ${name}`)
    }
  })

  it('asks for the AI to be chosen in Settings, or says which one answers and where to change it', () => {
    assert.deepEqual(said('model', vi), {
      text: 'Trước hết, hãy chọn AI cho trợ lý. Bấm vào Cài đặt đang sáng.',
      aloud: true
    })
    for (const t of LANGS) {
      for (const model of [null, { kind: 'none' } as const])
        assert.equal(at('model', t, { model }).text, t.tour.steps.model.text)
      assert.ok(at('model', t).text.includes(t.header.settings), t.locale)
      // The online service by the name people know, not its model; the SLM by its own name.
      const cloud = at('model', t, { model: CLOUD })
      const local = at('model', t, { model: LOCAL })
      assert.equal(cloud.text, t.tour.steps.model.cloud('Gemini'))
      assert.equal(local.text, t.tour.steps.model.local('Qwen3.5 4B'))
      for (const { text, aloud } of [cloud, local]) {
        assert.equal(aloud, true)
        for (const name of [t.header.settings, t.settings.tabs.ai])
          assert.ok(text.includes(name), `${text} / ${name}`)
      }
    }
    assert.deepEqual(modelInUse({ model: { ...CLOUD, provider: 'openai' } }), {
      kind: 'cloud',
      name: 'OpenAI'
    })
    // Chosen, but Ollama is not running: it cannot answer, so the step sends the user to Settings and says why.
    const stopped: TourFacts = { ...START, model: { ...LOCAL, state: 'no-runtime' } }
    assert.equal(modelInUse(stopped), null)
    assert.equal(STEPS[stepAt('model')].canGoOn?.(stopped), false)
    for (const t of LANGS) {
      const said = at('model', t, stopped)
      assert.equal(said.text, t.tour.steps.model.noRuntime('Qwen3.5 4B'))
      assert.equal(said.aloud, true)
      assert.ok(said.text.includes('Ollama') && said.text.includes(t.header.settings), said.text)
    }
  })
})

describe('where the light and the guide are', () => {
  const overlap = (a: Box, b: Box): boolean =>
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  const WINDOWS: Size[] = [
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
    { width: 900, height: 600 },
    { width: 640, height: 560 },
    { width: 360, height: 640 }
  ]
  /** What the guide needs beside the light: the gap between them and its distance from the edge of the window. */
  const ROOM = 16 + 12

  it('lights the target with a little room around it, within the window', () => {
    const size = { width: 800, height: 600 }
    assert.deepEqual(litBox({ left: 100, top: 100, width: 50, height: 40 }, size), {
      left: 94,
      top: 94,
      width: 62,
      height: 52
    })
    assert.deepEqual(litBox({ left: 0, top: 560, width: 800, height: 60 }, size), {
      left: 2,
      top: 554,
      width: 796,
      height: 44
    })
  })

  it('puts the guide into the middle when nothing is lit', () => {
    const size = { width: 800, height: 600 }
    assert.deepEqual(placeGuide(null, { width: 300, height: 200 }, size), { left: 250, top: 200 })
  })

  it('puts the guide under the light, else above it', () => {
    const size = { width: 800, height: 600 }
    const guide = { width: 300, height: 200 }
    const top = { left: 300, top: 20, width: 200, height: 40 }
    assert.deepEqual(placeGuide(top, guide, size), { left: 250, top: 76 })
    const bottom = { left: 300, top: 540, width: 200, height: 40 }
    assert.deepEqual(placeGuide(bottom, guide, size), { left: 250, top: 324 })
  })

  it('never covers what is lit while there is room beside it, and never leaves the window', () => {
    let tried = 0
    for (const size of WINDOWS) {
      const guide = { width: Math.min(340, size.width - 24), height: 190 }
      for (const width of [24, 180, 420, size.width - 12])
        for (const height of [24, 90, 300, size.height - 12])
          for (let left = 2; left + width <= size.width - 2; left += 40)
            for (let top = 2; top + height <= size.height - 2; top += 40) {
              const lit = { left, top, width, height }
              const place = { ...placeGuide(lit, guide, size), ...guide }
              const where = JSON.stringify({ size, lit, place })
              assert.ok(place.left >= 12 && place.top >= 12, where)
              assert.ok(place.left + place.width <= size.width - 12, where)
              assert.ok(place.top + place.height <= size.height - 12, where)
              const beside = Math.max(left, size.width - left - width) >= guide.width + ROOM
              const above = Math.max(top, size.height - top - height) >= guide.height + ROOM
              if (beside || above) assert.ok(!overlap(lit, place), where)
              tried++
            }
    }
    assert.ok(tried > 1000)
  })

  it('shows the start of a guide that is higher than the window', () => {
    const guide = { width: 336, height: 400 }
    const lit = { left: 10, top: 10, width: 40, height: 40 }
    assert.equal(placeGuide(lit, guide, { width: 360, height: 300 }).top, 12)
  })
})

describe('the voice of the guide', () => {
  /** Reads a text until it is told that it is through with it, or to stop. */
  class FakeVoice {
    readonly said: string[] = []
    stops = 0
    state: TTSState = 'idle'
    speaksLanguage = true
    private finish: () => void = () => undefined

    initialize = async (): Promise<void> => undefined
    getStatus = (): TTSStatus => ({
      state: this.state,
      isSpeaking: this.state === 'speaking',
      selectedVoice: null,
      speaksLanguage: this.speaksLanguage,
      warning: null,
      error: null,
      latencyMs: null
    })
    speak = (text: string): Promise<void> => {
      this.said.push(text)
      this.state = 'speaking'
      return new Promise((done) => (this.finish = done))
    }
    stop = (): void => {
      this.stops++
      this.end()
    }
    end(): void {
      this.state = 'idle'
      this.finish()
    }
  }
  const soon = (): Promise<void> => delay(15)
  afterEach(() => mock.restoreAll())

  it('waits until the answer has been read', async () => {
    const voice = new FakeVoice()
    for (const state of ['queued', 'speaking'] as const) {
      voice.state = state
      const stop = sayAsGuide('a', voice, { momentMs: 1 })
      await soon()
      assert.deepEqual(voice.said, [])
      stop()
    }
    sayAsGuide('b', voice, { momentMs: 1 })
    voice.end()
    await soon()
    assert.deepEqual(voice.said, ['b'])
  })

  it('stops in the middle of a sentence when the step is over', async () => {
    const voice = new FakeVoice()
    const stop = sayAsGuide('a', voice, { momentMs: 1 })
    await soon()
    stop()
    assert.deepEqual([voice.said, voice.stops, voice.state], [['a'], 1, 'idle'])
  })

  it('leaves the voice to what reads now', async () => {
    const voice = new FakeVoice()
    // Not its turn yet.
    voice.state = 'speaking'
    sayAsGuide('a', voice, { momentMs: 1 })()
    // Through with its own sentence.
    voice.end()
    const stop = sayAsGuide('b', voice, { momentMs: 1 })
    await soon()
    voice.end()
    await soon()
    void voice.speak('the answer')
    stop()
    await soon()
    assert.deepEqual([voice.said, voice.stops], [['b', 'the answer'], 0])
  })

  it('plays a recording where there is one, whether or not there is a voice', async () => {
    const voice = new FakeVoice()
    voice.speaksLanguage = false
    const recording = { play: mock.fn(async () => undefined), pause: mock.fn() }
    const stop = sayAsGuide('a', voice, { recording, momentMs: 1 })
    await soon()
    assert.deepEqual([recording.play.mock.callCount(), recording.pause.mock.callCount()], [1, 0])
    stop()
    assert.deepEqual([recording.pause.mock.callCount(), voice.said, voice.stops], [1, [], 0])
  })

  it('has the first step recorded as it is written in every language', () => {
    for (const [lang, t] of Object.entries(TEXTS)) {
      const file = join(__dirname, `../src/renderer/src/tour/voice/sign-in.${lang}.ogg`)
      const title = Buffer.from(`title=${t.tour.steps.signIn.text}`)
      assert.ok(readFileSync(file).includes(title), `${file} says something else`)
    }
  })

  it('says nothing without a voice for the language, and takes a failure', async () => {
    const voice = new FakeVoice()
    voice.speaksLanguage = false
    sayAsGuide('a', voice, { momentMs: 1 })
    await soon()
    assert.deepEqual(voice.said, [])

    const warn = mock.method(console, 'warn', () => undefined)
    voice.initialize = () => Promise.reject(Error('no sound'))
    sayAsGuide('b', voice, { momentMs: 1 })
    await soon()
    assert.deepEqual([voice.said, warn.mock.callCount()], [[], 1])
  })
})
