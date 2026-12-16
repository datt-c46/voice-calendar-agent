import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import {
  createLocalLlm,
  DEFAULT_OLLAMA_URL,
  LOCAL_MODEL,
  ollamaUrl,
  shortened,
  type LocalLlm
} from '../src/main/llm/localLlm'
import type { LocalLlmStatusDTO } from '../src/shared/ipc'
import { startFakeOllama, type FakeOllama } from './helpers/fakeOllama'

const request = { system: 'Answer in JSON.', prompt: 'Xin chào', jsonSchema: { type: 'object' } }

describe('the language model on this computer', () => {
  let ollama: FakeOllama
  let llm: LocalLlm
  let logged: unknown[]

  beforeEach(async () => {
    ollama = await startFakeOllama()
    logged = []
    llm = createLocalLlm({
      url: ollama.url,
      answerTimeoutMs: 200,
      log: (...args) => logged.push(...args)
    })
  })
  afterEach(() => ollama.close())

  const until = async (
    check: (status: LocalLlmStatusDTO) => boolean
  ): Promise<LocalLlmStatusDTO> => {
    for (let i = 0; i < 200; i++) {
      const status = await llm.status()
      if (check(status)) return status
      await new Promise((ok) => setTimeout(ok, 10))
    }
    throw new Error(`still ${JSON.stringify(await llm.status())}`)
  }

  it('is asked with the request of the server, and its JSON is handed on', async () => {
    ollama.installed.add(LOCAL_MODEL.id)
    ollama.answer = '{"intent":"CHAT","reply":"Chào bạn"}'
    assert.deepEqual(await llm.ask(request), {
      installed: true,
      answer: { intent: 'CHAT', reply: 'Chào bạn' }
    })
    const [chat] = ollama.chats
    assert.equal(chat['model'], LOCAL_MODEL.id)
    assert.equal(chat['think'], false)
    assert.equal(chat['stream'], false)
    assert.deepEqual(chat['format'], request.jsonSchema)
    assert.equal(chat['system'], request.system)
    assert.equal(chat['prompt'], request.prompt)
  })

  it('has no answer when it talks nonsense, takes too long or Ollama is closed', async () => {
    ollama.installed.add(LOCAL_MODEL.id)
    for (const nonsense of ['{"intent":', '[1]', '"text"', '']) {
      ollama.answer = nonsense
      assert.deepEqual(await llm.ask(request), { installed: true, answer: null }, nonsense)
    }
    ollama.delayMs = 1000
    assert.deepEqual(await llm.ask(request), { installed: true, answer: null })
    await ollama.close()
    assert.deepEqual(await llm.ask(request), { installed: true, answer: null })
    assert.ok(!JSON.stringify(logged).includes(request.prompt))
  })

  it('is asked without its own penalty on words it has used before', async () => {
    ollama.installed.add(LOCAL_MODEL.id)
    await llm.ask(request)
    await llm.talk([{ role: 'user', content: 'Viết hàm Fibonacci' }])
    for (const body of [ollama.chats[0], ollama.talks[0]])
      assert.equal((body['options'] as Record<string, unknown>)['presence_penalty'], 0)
  })

  describe('a conversation in plain words', () => {
    const messages = [
      { role: 'system' as const, content: 'Be short.' },
      { role: 'user' as const, content: 'Viết hàm Fibonacci' }
    ]
    beforeEach(() => void ollama.installed.add(LOCAL_MODEL.id))

    it('is handed on as it is, and answered in words', async () => {
      ollama.words = ' def fib(n): ...\n'
      assert.equal(await llm.talk(messages), 'def fib(n): ...')
      const [body] = ollama.talks
      assert.deepEqual(body['messages'], messages)
      assert.equal(body['think'], false)
      assert.equal(body['stream'], false)
      assert.equal(body['format'], undefined)
      // Other options would make Ollama start the model a second time.
      await llm.ask(request)
      const room = (asked: Record<string, unknown>): unknown =>
        (asked['options'] as Record<string, unknown>)['num_ctx']
      assert.equal(room(body), room(ollama.chats[0]))
    })

    it('has no answer when there is none', async () => {
      ollama.words = '  '
      assert.equal(await llm.talk(messages), null)
      ollama.delayMs = 1000
      assert.equal(await llm.talk(messages), null)
      ollama.installed.clear()
      assert.equal(await llm.talk(messages), null)
      assert.ok(!JSON.stringify(logged).includes('Fibonacci'))
    })

    it('ends with a whole sentence when the model ran out of room', async () => {
      ollama.words = 'Một câu. Hai câu. Câu thứ ba bị'
      ollama.doneReason = 'length'
      assert.equal(await llm.talk(messages), 'Một câu. Hai câu. …')
      assert.equal(shortened('không có dấu chấm nào'), 'không có dấu chấm nào …')
      assert.equal(
        shortened('Đây:\n```python\nfor i in x:\n  pri'),
        'Đây:\n```python\nfor i in x:\n```\n…'
      )
    })

    it('goes before what can wait', async () => {
      ollama.delayMs = 60
      const title = llm.ask(request, { yields: true })
      await new Promise((ok) => setTimeout(ok, 20))
      assert.equal(await llm.talk(messages), 'Xin chào!')
      assert.deepEqual(await title, { installed: true, answer: null, interrupted: true })
    })
  })

  describe('a try', () => {
    it('gives the words of the model and how long they took', async () => {
      ollama.installed.add(LOCAL_MODEL.id)
      ollama.words = 'Chào bạn, tôi là Qwen.'
      ollama.delayMs = 30
      const result = await llm.test('Bạn là ai?')
      assert.ok(result.ok)
      assert.equal(result.reply, 'Chào bạn, tôi là Qwen.')
      assert.ok(result.milliseconds >= 25 && result.milliseconds < 5000)
      assert.deepEqual(ollama.talks[0]['messages'], [{ role: 'user', content: 'Bạn là ai?' }])
    })

    it('does not keep a model in memory for long that is turned off', async () => {
      ollama.installed.add(LOCAL_MODEL.id)
      await llm.test('Bạn là ai?')
      await llm.keepReady(true)
      await llm.test('Bạn là ai?')
      assert.deepEqual(
        ollama.talks.map((body) => body['keep_alive']),
        ['1m', '10m']
      )
    })

    it('says what is missing', async () => {
      assert.deepEqual(await llm.test('Bạn là ai?'), { ok: false, reason: 'not-installed' })
      ollama.installed.add(LOCAL_MODEL.id)
      ollama.words = ''
      assert.deepEqual(await llm.test('Bạn là ai?'), { ok: false, reason: 'no-answer' })
      ollama.delayMs = 1000
      assert.deepEqual(await llm.test('Bạn là ai?'), { ok: false, reason: 'no-answer' })
      await ollama.close()
      assert.deepEqual(await llm.test('Bạn là ai?'), { ok: false, reason: 'no-runtime' })
    })
  })

  it('tells whether it is in memory already', async () => {
    ollama.installed.add(LOCAL_MODEL.id)
    assert.equal((await llm.status()).memory, 'empty')
    ollama.delayMs = 40
    const reading = llm.keepReady(true)
    assert.equal((await llm.status()).memory, 'loading')
    await reading
    assert.equal((await llm.status()).memory, 'loaded')
  })

  describe('a question that can wait', () => {
    const title = { ...request, prompt: 'Conversation 1' }
    const interrupted = { installed: true, answer: null, interrupted: true }
    const answered = { installed: true, answer: {} }
    const sleep = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms))
    const prompts = (): unknown[] => ollama.chats.map((chat) => chat['prompt'])

    beforeEach(() => void ollama.installed.add(LOCAL_MODEL.id))

    it('is answered like any other while nothing else is asked', async () => {
      assert.deepEqual(await llm.ask(title, { yields: true }), answered)
      assert.deepEqual(await llm.ask(title, { yields: true }), answered)
      assert.equal(ollama.takenBack, 0)
    })

    it('is taken back for one that cannot', async () => {
      ollama.delayMs = 60
      const waiting = llm.ask(title, { yields: true })
      await sleep(20)
      const urgent = llm.ask(request)
      assert.deepEqual(await waiting, interrupted)
      assert.deepEqual(await urgent, answered)
      assert.deepEqual(prompts(), [title.prompt, request.prompt])
      assert.equal(ollama.takenBack, 1, 'the model does not go on with it')
      assert.deepEqual(
        await llm.ask(title, { yields: true }),
        answered,
        'and it can be asked again'
      )
      assert.deepEqual(logged, [])
    })

    it('does not begin while another one is being answered', async () => {
      ollama.delayMs = 60
      const urgent = [llm.ask(request), llm.ask(request)]
      assert.deepEqual(await llm.ask(title, { yields: true }), interrupted)
      await Promise.all(urgent)
      const first = llm.ask(title, { yields: true })
      assert.deepEqual(await llm.ask(title, { yields: true }), interrupted, 'one at a time')
      assert.deepEqual(await first, answered)
      assert.equal(ollama.chats.length, 3)
    })

    it('gives way when this computer is needed for something else', async () => {
      llm.giveWay()
      ollama.delayMs = 60
      const waiting = llm.ask(title, { yields: true })
      const urgent = llm.ask(request)
      llm.giveWay()
      assert.deepEqual(await waiting, interrupted)
      assert.deepEqual(await urgent, answered, 'only what can wait')
    })

    it('does not keep a model in memory that is turned off', async () => {
      await llm.keepReady(true)
      ollama.delayMs = 60
      const waiting = llm.ask(title, { yields: true })
      await sleep(20)
      await llm.keepReady(false)
      assert.deepEqual(await waiting, interrupted)
      assert.equal(ollama.loaded, false)
    })

    it('has no answer when it takes too long, and cannot be asked without a model', async () => {
      ollama.delayMs = 1000
      assert.deepEqual(await llm.ask(title, { yields: true }), { installed: true, answer: null })
      ollama.installed.clear()
      assert.deepEqual(await llm.ask(title, { yields: true }), { installed: false })
    })
  })

  describe('kept ready', () => {
    it('is read into memory before any question, the way it is asked later', async () => {
      ollama.installed.add(LOCAL_MODEL.id)
      await llm.keepReady(true)
      assert.equal(ollama.loaded, true)
      assert.equal(ollama.chats.length, 0)
      const [load] = ollama.loads
      assert.equal(load['model'], LOCAL_MODEL.id)
      assert.equal(load['prompt'], undefined)
      assert.notEqual(load['keep_alive'], 0)

      await llm.ask(request)
      // Other options would make Ollama start the model a second time.
      const asked = ollama.chats[0]['options'] as Record<string, unknown>
      assert.deepEqual(load['options'], { num_ctx: asked['num_ctx'] })
      assert.equal(load['keep_alive'], ollama.chats[0]['keep_alive'])
    })

    it('is read once while it is being read, and again later to stay', async () => {
      ollama.installed.add(LOCAL_MODEL.id)
      ollama.delayMs = 30
      await Promise.all([llm.keepReady(true), llm.keepReady(true), llm.keepReady(true)])
      assert.equal(ollama.loads.length, 1)
      await llm.keepReady(true)
      assert.equal(ollama.loads.length, 2)
    })

    it('is let go when it is turned off', async () => {
      ollama.installed.add(LOCAL_MODEL.id)
      await llm.keepReady(true)
      await llm.keepReady(false)
      assert.equal(ollama.loaded, false)
      assert.equal(ollama.loads.at(-1)?.['keep_alive'], 0)
    })

    it('stays when it is turned off and on again while it is read', async () => {
      ollama.installed.add(LOCAL_MODEL.id)
      ollama.delayMs = 30
      await Promise.all([llm.keepReady(true), llm.keepReady(false), llm.keepReady(true)])
      assert.equal(ollama.loaded, true)
      assert.equal(ollama.loads.length, 1)
    })

    it('is read as soon as its download is done, unless it was turned off meanwhile', async () => {
      await llm.download()
      await llm.keepReady(true)
      assert.equal(ollama.loads.length, 0)
      await until(() => ollama.pulling === 1)
      ollama.finish()
      await until((status) => status.state === 'installed' && ollama.loaded)

      await llm.remove()
      ollama.loads.length = 0
      ollama.loaded = false
      await llm.download()
      await llm.keepReady(false)
      await until(() => ollama.pulling === 1)
      ollama.finish()
      await until((status) => status.state === 'installed')
      await new Promise((ok) => setTimeout(ok, 30))
      assert.equal(ollama.loaded, false)
    })

    it('never fails: nothing to read is fine, a closed Ollama is logged', async () => {
      await llm.keepReady(true)
      await llm.keepReady(false)
      assert.deepEqual(logged, [])
      await ollama.close()
      await llm.keepReady(true)
      assert.match(String(logged[0]), /could not load/)
    })
  })

  it('cannot be asked before it is installed', async () => {
    assert.deepEqual(await llm.ask(request), { installed: false })
    await llm.download()
    assert.deepEqual(await llm.ask(request), { installed: false })
    await llm.cancelDownload()
  })

  it('is downloaded with its progress, once', async () => {
    assert.deepEqual(await llm.status(), {
      state: 'not-installed',
      model: LOCAL_MODEL.name,
      bytes: LOCAL_MODEL.bytes
    })
    const started = await Promise.all([llm.download(), llm.download()])
    assert.deepEqual(
      started.map((status) => status.state),
      ['downloading', 'downloading']
    )
    await until(() => ollama.pulling === 1)
    ollama.advance(0.42)
    await until((status) => status.percent === 42)
    ollama.advance(0.4) // a retried part must not turn the bar back
    ollama.advance(1)
    // All received, but not yet checked by Ollama.
    await until((status) => status.percent === 99)
    ollama.finish()
    await until((status) => status.state === 'installed')
    assert.equal((await llm.download()).state, 'installed')
    assert.equal(ollama.pulling, 0)
  })

  it('stops downloading when asked to, and can start again', async () => {
    await llm.download()
    await until(() => ollama.pulling === 1)
    const stopped = await llm.cancelDownload()
    assert.equal(stopped.state, 'not-installed')
    assert.equal(stopped.problem, undefined)
    await until(() => ollama.pulling === 0)
    await llm.download()
    await until(() => ollama.pulling === 1)
    ollama.finish()
    await until((status) => status.state === 'installed')
  })

  for (const [error, problem] of [
    ['write /blobs/x: no space left on device', 'disk-full'],
    ['pull model manifest: 412: requires a newer version of Ollama', 'outdated'],
    ['connection reset by peer', 'download-failed']
  ] as const)
    it(`says why a download failed: ${problem}`, async () => {
      await llm.download()
      await until(() => ollama.pulling === 1)
      ollama.finish(error)
      assert.equal((await until((status) => status.state !== 'downloading')).problem, problem)
      assert.equal((await llm.download()).problem, undefined)
      await llm.cancelDownload()
    })

  it('counts a download that just ends as failed', async () => {
    await llm.download()
    await until(() => ollama.pulling === 1)
    await ollama.close()
    await until((status) => status.state === 'no-runtime')
    assert.equal((await llm.ask(request)).installed, true)
  })

  it('is deleted, also when it is already gone', async () => {
    ollama.installed.add(LOCAL_MODEL.id)
    ollama.installed.add('someone-elses:1b')
    assert.equal((await llm.remove()).state, 'not-installed')
    assert.equal((await llm.remove()).state, 'not-installed')
    assert.deepEqual([...ollama.installed], ['someone-elses:1b'])
  })

  it('needs Ollama', async () => {
    await ollama.close()
    assert.equal((await llm.status()).state, 'no-runtime')
    assert.equal((await llm.download()).state, 'no-runtime')
    assert.equal((await llm.remove()).state, 'no-runtime')
  })
})

describe('the address of Ollama', () => {
  it('is always on this computer', () => {
    const at = (VOICE_CALENDAR_OLLAMA_URL: string): string =>
      ollamaUrl({ VOICE_CALENDAR_OLLAMA_URL })
    assert.equal(ollamaUrl({}), DEFAULT_OLLAMA_URL)
    assert.equal(at('http://localhost:5000/'), 'http://localhost:5000')
    assert.equal(at('http://[::1]:5000'), 'http://[::1]:5000')
    for (const elsewhere of [
      'http://example.com:11434',
      'http://127.0.0.1.example.com',
      'http://127.0.0.1@example.com',
      'file:///etc/passwd',
      'nonsense'
    ])
      assert.equal(at(elsewhere), DEFAULT_OLLAMA_URL, elsewhere)
  })
})
