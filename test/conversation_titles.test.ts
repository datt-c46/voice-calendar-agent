import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import {
  createTitler,
  needsTitle,
  type TitleMaker,
  type Titler,
  type TitlerState
} from '../src/renderer/src/utils/conversationTitles'
import type { ConversationSummary, ConversationTitle } from '../src/shared/backend'

const at = (minute: number): string => new Date(Date.UTC(2026, 11, 16, 8, minute)).toISOString()
const talk = (id: string, more: Partial<ConversationSummary> = {}): ConversationSummary => ({
  id,
  title: `Câu đầu của ${id}`,
  titledAt: null,
  createdAt: at(0),
  updatedAt: at(10),
  ...more
})

describe('a conversation needs a title', () => {
  const needs = (
    more: Partial<ConversationSummary>,
    state: { current?: string; maker?: TitleMaker } = {}
  ): boolean => needsTitle(talk('a', more), { current: undefined, maker: 'online', ...state })

  it('until a model has named it', () => {
    for (const maker of ['device', 'online', 'rules'] as const) {
      assert.equal(needs({}, { maker }), true, maker)
      assert.equal(needs({}, { maker, current: 'a' }), true, `${maker}, also on screen`)
      assert.equal(needs({ titledAt: at(10) }, { maker }), false, maker)
    }
  })

  it('again when more was said since, once it is no longer on screen', () => {
    const older = { titledAt: at(9) }
    assert.equal(needs(older), true)
    assert.equal(needs(older, { current: 'b' }), true)
    assert.equal(needs(older, { current: 'a' }), false)
    assert.equal(needs(older, { maker: 'rules' }), false, 'what a model has written is better')
  })

  it('never from a server that names none', () => {
    assert.equal(needs({ titledAt: undefined }), false)
  })
})

describe('naming conversations', () => {
  interface Question {
    ids: string[]
    maker: TitleMaker
    /** Ends it: with titles for all, with null, or with an error. */
    answer: (how?: 'interrupted' | 'failed') => Promise<void>
  }
  let questions: Question[]
  let named: string[]
  let titler: Titler
  let warnings: string[]
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 10; i++) await Promise.resolve()
  }
  const tell = (
    items: (string | ConversationSummary)[],
    more: Partial<Omit<TitlerState, 'items'>> = {}
  ): void =>
    titler.update({
      items: items.map((item) => (typeof item === 'string' ? talk(item) : item)),
      current: undefined,
      maker: 'online',
      busy: false,
      ...more
    })
  const asked = (): string[] => questions.map(({ ids }) => ids.join(''))

  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout'] })
    warnings = []
    mock.method(console, 'warn', (...words: unknown[]) => warnings.push(words.join(' ')))
    questions = []
    named = []
    titler = createTitler({
      pauseMs: 1000,
      ask: (ids, maker) =>
        new Promise((resolve, reject) => {
          questions.push({
            ids,
            maker,
            answer: (how) => {
              if (how === 'failed') reject(new Error('RATE_LIMITED: slow down'))
              else
                resolve(
                  how ? null : ids.map((id) => ({ id, title: `Tên ${id}`, titledAt: at(10) }))
                )
              return settle()
            }
          })
        }),
      onTitles: (titles: ConversationTitle[]) => named.push(...titles.map(({ id }) => id))
    })
  })
  afterEach(() => {
    titler.stop()
    mock.reset()
    mock.timers.reset()
  })

  for (const maker of ['online', 'rules'] as const)
    it(`asks for all of them at once, at most 20 in one request (${maker})`, async () => {
      const items = Array.from({ length: 45 }, (_, i) => `${i};`)
      tell(items, { maker })
      assert.equal(questions.length, 1, 'one request after the other')
      await questions[0].answer()
      await questions[1].answer()
      await questions[2].answer()
      assert.deepEqual(
        questions.map(({ ids }) => ids.length),
        [20, 20, 5]
      )
      assert.deepEqual(named, items)
      assert.ok(questions.every((question) => question.maker === maker))
    })

  it('asks only about those that need it, and about each once as it is', async () => {
    const done = talk('b', { titledAt: at(10) })
    tell(['a', done, 'c'])
    assert.deepEqual(asked(), ['ac'])
    tell(['a', done, 'c'], { current: 'a' })
    await questions[0].answer()
    // A model that gives no title leaves it as it was: that is no reason to go on asking.
    tell(['a', done, 'c'])
    await settle()
    assert.deepEqual(asked(), ['ac'])

    const more = talk('a', { updatedAt: at(11) })
    tell([more, done, 'c'])
    assert.deepEqual(asked(), ['ac', 'a'], 'more was said in it')
    await questions[1].answer()
    tell([more, done, 'c'], { maker: 'rules' })
    assert.deepEqual(asked(), ['ac', 'a', 'ac'], 'something else can name them now')
  })

  it('goes on after a failure, with what it was not about', async () => {
    tell(['a'])
    tell(['b', 'a'])
    await questions[0].answer('failed')
    assert.deepEqual(asked(), ['a', 'b'])
    await questions[1].answer()
    assert.deepEqual(named, ['b'])
    assert.equal(warnings.length, 1)
    tell(['b', 'a'])
    assert.equal(questions.length, 2)
  })

  describe('with the model on this computer', () => {
    const device = { maker: 'device' } as const
    const wait = (ms: number): Promise<void> => {
      mock.timers.tick(ms)
      return settle()
    }

    it('takes one after the other, and rests before each', async () => {
      tell(['a', 'b', 'c'], device)
      await wait(999)
      assert.deepEqual(asked(), [])
      await wait(1)
      assert.deepEqual(asked(), ['a'])
      await wait(5000)
      assert.deepEqual(asked(), ['a'], 'the first one is still at work')
      await questions[0].answer()
      await wait(999)
      assert.deepEqual(asked(), ['a'])
      await wait(1)
      assert.deepEqual(asked(), ['a', 'b'])
      assert.deepEqual(named, ['a'])
    })

    it('leaves commands their time', async () => {
      tell(['a'], device)
      await wait(900)
      tell(['a'], { ...device, busy: true })
      await wait(5000)
      assert.deepEqual(asked(), [])
      tell(['a'], device)
      await wait(999)
      assert.deepEqual(asked(), [], 'the pause begins when the command is done')
      await wait(1)
      assert.deepEqual(asked(), ['a'])
    })

    it('asks again when a command came in between', async () => {
      tell(['a', 'b'], device)
      await wait(1000)
      tell(['a', 'b'], { ...device, busy: true })
      await questions[0].answer('interrupted')
      await wait(5000)
      assert.deepEqual(asked(), ['a'])
      tell(['a', 'b'], device)
      await wait(1000)
      assert.deepEqual(asked(), ['a', 'a'])
      assert.deepEqual(named, [])
    })

    it('leaves the rest to an online model that takes over', async () => {
      tell(['a', 'b', 'c'], device)
      await wait(1000)
      tell(['a', 'b', 'c'])
      assert.deepEqual(asked(), ['a'], 'one request after the other')
      await questions[0].answer()
      assert.deepEqual(asked(), ['a', 'abc'])
      tell(['a', 'b', 'c'], device)
      tell(['a', 'b', 'c'])
      await questions[1].answer()
      await wait(5000)
      assert.equal(questions.length, 2)
    })
  })

  it('says and does nothing more once it is stopped', async () => {
    tell(['a'])
    titler.stop()
    await questions[0].answer()
    assert.deepEqual(named, [])
    tell(['a'], { maker: 'device' })
    titler.stop()
    mock.timers.tick(5000)
    await settle()
    assert.equal(questions.length, 1)
  })
})
