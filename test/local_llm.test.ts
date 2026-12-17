import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import {
  createLocalLlm,
  DEFAULT_OLLAMA_URL,
  ollamaUrl,
  shortened,
  type LocalLlm
} from '../src/main/llm/localLlm'
import type { OllamaRuntime } from '../src/main/llm/ollamaRuntime'
import type { LocalLlmStatusDTO } from '../src/shared/ipc'
import { DEFAULT_LOCAL_MODEL, LOCAL_MODELS, type LocalModelId } from '../src/shared/localModels'
import { startFakeOllama, type FakeOllama } from './helpers/fakeOllama'

const MODEL = DEFAULT_LOCAL_MODEL
const OTHER: LocalModelId = 'gemma3:4b'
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

  const of = (all: LocalLlmStatusDTO[], id: LocalModelId = MODEL): LocalLlmStatusDTO =>
    all.find((status) => status.id === id) ?? assert.fail(`no ${id}`)
  const statusOf = async (id?: LocalModelId): Promise<LocalLlmStatusDTO> =>
    of(await llm.status(), id)

  const until = async (
    check: (status: LocalLlmStatusDTO) => boolean,
    id?: LocalModelId
  ): Promise<LocalLlmStatusDTO> => {
    for (let i = 0; i < 200; i++) {
      const status = await statusOf(id)
      if (check(status)) return status
      await new Promise((ok) => setTimeout(ok, 10))
    }
    throw new Error(`still ${JSON.stringify(await llm.status())}`)
  }

  it('is asked with the request of the server, and its JSON is handed on', async () => {
    ollama.installed.add(MODEL)
    ollama.answer = '{"intent":"CHAT","reply":"Chào bạn"}'
    assert.deepEqual(await llm.ask(MODEL, request), {
      installed: true,
      answer: { intent: 'CHAT', reply: 'Chào bạn' }
    })
    const [chat] = ollama.chats
    assert.equal(chat['model'], MODEL)
    assert.equal(chat['think'], false)
    assert.equal(chat['stream'], false)
    assert.deepEqual(chat['format'], request.jsonSchema)
    assert.equal(chat['system'], request.system)
    assert.equal(chat['prompt'], request.prompt)
  })

  it('has no answer when it talks nonsense, takes too long or Ollama is closed', async () => {
    ollama.installed.add(MODEL)
    for (const nonsense of ['{"intent":', '[1]', '"text"', '']) {
      ollama.answer = nonsense
      assert.deepEqual(await llm.ask(MODEL, request), { installed: true, answer: null }, nonsense)
    }
    ollama.delayMs = 1000
    assert.deepEqual(await llm.ask(MODEL, request), { installed: true, answer: null })
    await ollama.close()
    assert.deepEqual(await llm.ask(MODEL, request), { installed: true, answer: null })
    assert.ok(!JSON.stringify(logged).includes(request.prompt))
  })

  it('is asked without its own penalty on words it has used before', async () => {
    ollama.installed.add(MODEL)
    await llm.ask(MODEL, request)
    await llm.talk(MODEL, [{ role: 'user', content: 'Viết hàm Fibonacci' }])
    for (const body of [ollama.chats[0], ollama.talks[0]])
      assert.equal((body['options'] as Record<string, unknown>)['presence_penalty'], 0)
  })

  describe('a conversation in plain words', () => {
    const messages = [
      { role: 'system' as const, content: 'Be short.' },
      { role: 'user' as const, content: 'Viết hàm Fibonacci' }
    ]
    beforeEach(() => void ollama.installed.add(MODEL))

    it('is handed on as it is, and answered in words', async () => {
      ollama.words = ' def fib(n): ...\n'
      assert.equal(await llm.talk(MODEL, messages), 'def fib(n): ...')
      const [body] = ollama.talks
      assert.deepEqual(body['messages'], messages)
      assert.equal(body['think'], false)
      assert.equal(body['stream'], false)
      assert.equal(body['format'], undefined)
      // Other options would make Ollama start the model a second time.
      await llm.ask(MODEL, request)
      const room = (asked: Record<string, unknown>): unknown =>
        (asked['options'] as Record<string, unknown>)['num_ctx']
      assert.equal(room(body), room(ollama.chats[0]))
    })

    it('has no answer when there is none', async () => {
      ollama.words = '  '
      assert.equal(await llm.talk(MODEL, messages), null)
      ollama.delayMs = 1000
      assert.equal(await llm.talk(MODEL, messages), null)
      ollama.installed.clear()
      assert.equal(await llm.talk(MODEL, messages), null)
      assert.ok(!JSON.stringify(logged).includes('Fibonacci'))
    })

    it('ends with a whole sentence when the model ran out of room', async () => {
      ollama.words = 'Một câu. Hai câu. Câu thứ ba bị'
      ollama.doneReason = 'length'
      assert.equal(await llm.talk(MODEL, messages), 'Một câu. Hai câu. …')
      assert.equal(shortened('không có dấu chấm nào'), 'không có dấu chấm nào …')
      assert.equal(
        shortened('Đây:\n```python\nfor i in x:\n  pri'),
        'Đây:\n```python\nfor i in x:\n```\n…'
      )
    })

    it('goes before what can wait', async () => {
      ollama.delayMs = 60
      const title = llm.ask(MODEL, request, { yields: true })
      await new Promise((ok) => setTimeout(ok, 20))
      assert.equal(await llm.talk(MODEL, messages), 'Xin chào!')
      assert.deepEqual(await title, { installed: true, answer: null, interrupted: true })
    })
  })

  describe('a try', () => {
    it('gives the words of the model and how long they took', async () => {
      ollama.installed.add(MODEL)
      ollama.words = 'Chào bạn, tôi là Qwen.'
      ollama.delayMs = 30
      const result = await llm.test(MODEL, 'Bạn là ai?')
      assert.ok(result.ok)
      assert.equal(result.reply, 'Chào bạn, tôi là Qwen.')
      assert.ok(result.milliseconds >= 25 && result.milliseconds < 5000)
      assert.deepEqual(ollama.talks[0]['messages'], [{ role: 'user', content: 'Bạn là ai?' }])
    })

    it('does not keep a model in memory for long that is turned off', async () => {
      ollama.installed.add(MODEL)
      await llm.test(MODEL, 'Bạn là ai?')
      await llm.keepReady(MODEL)
      await llm.test(MODEL, 'Bạn là ai?')
      assert.deepEqual(
        ollama.talks.map((body) => body['keep_alive']),
        ['1m', '10m']
      )
    })

    it('says what is missing', async () => {
      assert.deepEqual(await llm.test(MODEL, 'Bạn là ai?'), { ok: false, reason: 'not-installed' })
      ollama.installed.add(MODEL)
      ollama.words = ''
      assert.deepEqual(await llm.test(MODEL, 'Bạn là ai?'), { ok: false, reason: 'no-answer' })
      ollama.delayMs = 1000
      assert.deepEqual(await llm.test(MODEL, 'Bạn là ai?'), { ok: false, reason: 'no-answer' })
      await ollama.close()
      assert.deepEqual(await llm.test(MODEL, 'Bạn là ai?'), { ok: false, reason: 'no-runtime' })
    })
  })

  it('tells whether it is in memory already', async () => {
    ollama.installed.add(MODEL)
    assert.equal((await statusOf()).memory, 'empty')
    ollama.delayMs = 40
    const reading = llm.keepReady(MODEL)
    assert.equal((await statusOf()).memory, 'loading')
    await reading
    assert.equal((await statusOf()).memory, 'loaded')
  })

  describe('a question that can wait', () => {
    const title = { ...request, prompt: 'Conversation 1' }
    const interrupted = { installed: true, answer: null, interrupted: true }
    const answered = { installed: true, answer: {} }
    const sleep = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms))
    const prompts = (): unknown[] => ollama.chats.map((chat) => chat['prompt'])

    beforeEach(() => void ollama.installed.add(MODEL))

    it('is answered like any other while nothing else is asked', async () => {
      assert.deepEqual(await llm.ask(MODEL, title, { yields: true }), answered)
      assert.deepEqual(await llm.ask(MODEL, title, { yields: true }), answered)
      assert.equal(ollama.takenBack, 0)
    })

    it('is taken back for one that cannot', async () => {
      ollama.delayMs = 60
      const waiting = llm.ask(MODEL, title, { yields: true })
      await sleep(20)
      const urgent = llm.ask(MODEL, request)
      assert.deepEqual(await waiting, interrupted)
      assert.deepEqual(await urgent, answered)
      assert.deepEqual(prompts(), [title.prompt, request.prompt])
      assert.equal(ollama.takenBack, 1, 'the model does not go on with it')
      assert.deepEqual(
        await llm.ask(MODEL, title, { yields: true }),
        answered,
        'and it can be asked again'
      )
      assert.deepEqual(logged, [])
    })

    it('does not begin while another one is being answered', async () => {
      ollama.delayMs = 60
      const urgent = [llm.ask(MODEL, request), llm.ask(MODEL, request)]
      assert.deepEqual(await llm.ask(MODEL, title, { yields: true }), interrupted)
      await Promise.all(urgent)
      const first = llm.ask(MODEL, title, { yields: true })
      assert.deepEqual(await llm.ask(MODEL, title, { yields: true }), interrupted, 'one at a time')
      assert.deepEqual(await first, answered)
      assert.equal(ollama.chats.length, 3)
    })

    it('gives way when this computer is needed for something else', async () => {
      llm.giveWay()
      ollama.delayMs = 60
      const waiting = llm.ask(MODEL, title, { yields: true })
      const urgent = llm.ask(MODEL, request)
      llm.giveWay()
      assert.deepEqual(await waiting, interrupted)
      assert.deepEqual(await urgent, answered, 'only what can wait')
    })

    it('does not keep a model in memory that is turned off', async () => {
      await llm.keepReady(MODEL)
      ollama.delayMs = 60
      const waiting = llm.ask(MODEL, title, { yields: true })
      await sleep(20)
      await llm.keepReady(null)
      assert.deepEqual(await waiting, interrupted)
      assert.equal(ollama.loaded, false)
    })

    it('has no answer when it takes too long, and cannot be asked without a model', async () => {
      ollama.delayMs = 1000
      assert.deepEqual(await llm.ask(MODEL, title, { yields: true }), {
        installed: true,
        answer: null
      })
      ollama.installed.clear()
      assert.deepEqual(await llm.ask(MODEL, title, { yields: true }), { installed: false })
    })
  })

  describe('kept ready', () => {
    it('is read into memory before any question, the way it is asked later', async () => {
      ollama.installed.add(MODEL)
      await llm.keepReady(MODEL)
      assert.equal(ollama.loaded, true)
      assert.equal(ollama.chats.length, 0)
      const [load] = ollama.loads
      assert.equal(load['model'], MODEL)
      assert.equal(load['prompt'], undefined)
      assert.notEqual(load['keep_alive'], 0)

      await llm.ask(MODEL, request)
      // Other options would make Ollama start the model a second time.
      const asked = ollama.chats[0]['options'] as Record<string, unknown>
      assert.deepEqual(load['options'], { num_ctx: asked['num_ctx'] })
      assert.equal(load['keep_alive'], ollama.chats[0]['keep_alive'])
    })

    it('is read once while it is being read, and again later to stay', async () => {
      ollama.installed.add(MODEL)
      ollama.delayMs = 30
      await Promise.all([llm.keepReady(MODEL), llm.keepReady(MODEL), llm.keepReady(MODEL)])
      assert.equal(ollama.loads.length, 1)
      await llm.keepReady(MODEL)
      assert.equal(ollama.loads.length, 2)
    })

    it('is let go when it is turned off', async () => {
      ollama.installed.add(MODEL)
      await llm.keepReady(MODEL)
      await llm.keepReady(null)
      assert.equal(ollama.loaded, false)
      assert.equal(ollama.loads.at(-1)?.['keep_alive'], 0)
    })

    it('stays when it is turned off and on again while it is read', async () => {
      ollama.installed.add(MODEL)
      ollama.delayMs = 30
      await Promise.all([llm.keepReady(MODEL), llm.keepReady(null), llm.keepReady(MODEL)])
      assert.equal(ollama.loaded, true)
      assert.equal(ollama.loads.length, 1)
    })

    it('is read as soon as its download is done, unless it was turned off meanwhile', async () => {
      await llm.download(MODEL)
      await llm.keepReady(MODEL)
      assert.equal(ollama.loads.length, 0)
      await until(() => ollama.pulling === 1)
      ollama.finish()
      await until((status) => status.state === 'installed' && ollama.loaded)

      await llm.remove(MODEL)
      ollama.loads.length = 0
      ollama.loaded = false
      await llm.download(MODEL)
      await llm.keepReady(null)
      await until(() => ollama.pulling === 1)
      ollama.finish()
      await until((status) => status.state === 'installed')
      await new Promise((ok) => setTimeout(ok, 30))
      assert.equal(ollama.loaded, false)
    })

    it('never fails: nothing to read is fine, a closed Ollama is logged', async () => {
      await llm.keepReady(MODEL)
      await llm.keepReady(null)
      assert.deepEqual(logged, [])
      await ollama.close()
      await llm.keepReady(MODEL)
      assert.match(String(logged[0]), /could not load/)
    })
  })

  it('cannot be asked before it is installed', async () => {
    assert.deepEqual(await llm.ask(MODEL, request), { installed: false })
    await llm.download(MODEL)
    assert.deepEqual(await llm.ask(MODEL, request), { installed: false })
    await llm.cancelDownload(MODEL)
  })

  it('is downloaded with its progress, once', async () => {
    const { id, name, bytes } = LOCAL_MODELS[1]
    assert.deepEqual(await statusOf(id), { id, state: 'not-installed', model: name, bytes })
    const started = await Promise.all([llm.download(MODEL), llm.download(MODEL)])
    assert.deepEqual(
      started.map((all) => of(all).state),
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
    assert.equal(of(await llm.download(MODEL)).state, 'installed')
    assert.equal(ollama.pulling, 0)
  })

  it('is done once Ollama lists it, even when the end of its answer never comes', async () => {
    await llm.download(MODEL)
    await until(() => ollama.pulling === 1)
    ollama.advance(1)
    await until((status) => status.percent === 99)
    ollama.installed.add(MODEL) // checked and listed, but "success" is late
    assert.equal((await statusOf()).state, 'installed')
    await until(() => ollama.pulling === 0)
    assert.equal((await statusOf()).problem, undefined)
  })

  it('stops downloading when asked to, and can start again', async () => {
    await llm.download(MODEL)
    await until(() => ollama.pulling === 1)
    const stopped = of(await llm.cancelDownload(MODEL))
    assert.equal(stopped.state, 'not-installed')
    assert.equal(stopped.problem, undefined)
    await until(() => ollama.pulling === 0)
    await llm.download(MODEL)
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
      await llm.download(MODEL)
      await until(() => ollama.pulling === 1)
      ollama.finish(error)
      assert.equal((await until((status) => status.state !== 'downloading')).problem, problem)
      assert.equal(of(await llm.download(MODEL)).problem, undefined)
      await llm.cancelDownload(MODEL)
    })

  it('counts a download that just ends as failed', async () => {
    await llm.download(MODEL)
    await until(() => ollama.pulling === 1)
    await ollama.close()
    await until((status) => status.state === 'no-runtime')
    assert.equal((await llm.ask(MODEL, request)).installed, true)
  })

  it('is deleted, also when it is already gone', async () => {
    ollama.installed.add(MODEL)
    ollama.installed.add('someone-elses:1b')
    assert.equal(of(await llm.remove(MODEL)).state, 'not-installed')
    assert.equal(of(await llm.remove(MODEL)).state, 'not-installed')
    assert.deepEqual([...ollama.installed], ['someone-elses:1b'])
  })

  describe('of which there are several', () => {
    it('are listed with what they download, all of them with a few billion parameters', async () => {
      const all = await llm.status()
      assert.deepEqual(
        all.map(({ id, model, bytes }) => ({ id, name: model, bytes })),
        LOCAL_MODELS
      )
      assert.ok(all.every(({ bytes }) => bytes > 1e9 && bytes < 8e9))
      assert.equal(new Set(all.map(({ model }) => model)).size, all.length)
    })

    it('are asked by their name', async () => {
      ollama.installed.add(MODEL).add(OTHER)
      await llm.ask(OTHER, request)
      await llm.talk(OTHER, [{ role: 'user', content: 'Xin chào' }])
      await llm.test(OTHER, 'Bạn là ai?')
      assert.deepEqual(
        [...ollama.chats, ...ollama.talks].map((body) => body['model']),
        [OTHER, OTHER, OTHER]
      )
      ollama.installed.delete(OTHER)
      assert.deepEqual(await llm.ask(OTHER, request), { installed: false })
    })

    it('are downloaded side by side, while the one that is there goes on answering', async () => {
      ollama.installed.add(MODEL)
      await llm.download(OTHER)
      await llm.download('qwen3.5:2b')
      await until(() => ollama.pulling === 2)
      assert.equal((await llm.ask(MODEL, request)).installed, true)
      assert.deepEqual(await llm.ask(OTHER, request), { installed: false })
      await llm.cancelDownload('qwen3.5:2b')
      await until(() => ollama.pulling === 1)
      assert.equal((await statusOf(OTHER)).state, 'downloading')
      ollama.finish('no space left on device')
      const failed = await until((status) => status.state !== 'downloading', OTHER)
      assert.equal(failed.problem, 'disk-full')
      assert.deepEqual(
        (await llm.status()).filter(({ problem }) => problem).map(({ id }) => id),
        [OTHER]
      )
    })

    it('are in memory one at a time: the one that is wanted', async () => {
      ollama.installed.add(MODEL).add(OTHER)
      await llm.keepReady(MODEL)
      await llm.keepReady(OTHER)
      assert.deepEqual([...ollama.inMemory], [OTHER])
      assert.equal((await statusOf(OTHER)).memory, 'loaded')
      assert.equal((await statusOf(MODEL)).memory, 'empty')
      // Changed back before the first one has been read.
      ollama.delayMs = 30
      await Promise.all([llm.keepReady(MODEL), llm.keepReady(OTHER)])
      assert.deepEqual([...ollama.inMemory], [OTHER])
    })

    it('are deleted one by one', async () => {
      ollama.installed.add(MODEL).add(OTHER)
      const left = await llm.remove(OTHER)
      assert.equal(of(left, OTHER).state, 'not-installed')
      assert.equal(of(left).state, 'installed')
    })
  })

  it('needs Ollama', async () => {
    await ollama.close()
    assert.equal((await statusOf()).state, 'no-runtime')
    assert.equal(of(await llm.download(MODEL)).state, 'no-runtime')
    assert.equal(of(await llm.remove(MODEL)).state, 'no-runtime')
  })
})

describe('on a computer without Ollama', () => {
  const RUNTIME_BYTES = 1_000_000_000
  let url: string
  let ollama: FakeOllama | null
  let llm: LocalLlm
  let fake: OllamaRuntime & {
    onDisk: boolean
    installs: number
    progress: ((done: number, total: number) => void) | null
    signal: AbortSignal | null
    finish: (error?: string) => void
  }

  beforeEach(async () => {
    // A free port, where the app's own Ollama answers once it is started.
    const probe = await startFakeOllama()
    url = probe.url
    await probe.close()
    ollama = null
    let starting: Promise<FakeOllama> | null = null
    let done: { resolve: () => void; reject: (error: Error) => void } | null = null
    fake = {
      bytes: RUNTIME_BYTES,
      onDisk: false,
      installs: 0,
      progress: null,
      signal: null,
      installed: () => fake.onDisk,
      async start() {
        if (!fake.onDisk) return false
        // Started once, like the real one, when several ask at the same time.
        starting ??= startFakeOllama(Number(new URL(url).port))
        ollama = await starting
        return true
      },
      install(onProgress, signal) {
        fake.installs++
        fake.progress = onProgress
        fake.signal = signal
        return new Promise<void>((resolve, reject) => {
          done = { resolve, reject }
          signal.addEventListener('abort', () => reject(new Error('aborted')))
        })
      },
      finish(error) {
        if (error) return done?.reject(new Error(error))
        fake.onDisk = true
        done?.resolve()
      },
      stop: () => undefined
    }
    llm = createLocalLlm({ url, runtime: fake, answerTimeoutMs: 200 })
  })
  afterEach(() => ollama?.close())

  const statusOf = async (): Promise<LocalLlmStatusDTO> =>
    (await llm.status()).find(({ id }) => id === MODEL) ?? assert.fail('no model')
  const until = async (
    check: (status: LocalLlmStatusDTO) => boolean
  ): Promise<LocalLlmStatusDTO> => {
    for (let i = 0; i < 300; i++) {
      const status = await statusOf()
      if (check(status)) return status
      await new Promise((ok) => setTimeout(ok, 10))
    }
    throw new Error(`still ${JSON.stringify(await statusOf())}`)
  }

  it('can be downloaded, with Ollama first, in one go and one progress', async () => {
    const { bytes } = LOCAL_MODELS.find(({ id }) => id === MODEL) ?? assert.fail()
    const before = await statusOf()
    assert.equal(before.state, 'not-installed')
    assert.equal(before.runtimeBytes, RUNTIME_BYTES)
    await Promise.all([llm.download(MODEL), llm.download(OTHER)])
    assert.equal(fake.installs, 1) // one Ollama for both
    const total = RUNTIME_BYTES + bytes
    fake.progress?.(RUNTIME_BYTES, RUNTIME_BYTES)
    const halfway = await until(({ percent = 0 }) => percent > 0)
    assert.equal(halfway.state, 'downloading')
    assert.equal(halfway.runtimeBytes, RUNTIME_BYTES)
    assert.equal(halfway.percent, Math.floor((RUNTIME_BYTES / total) * 100))
    fake.finish()
    await until(() => ollama?.pulling === 2)
    ollama?.advance(1)
    await until(({ percent }) => percent === 99)
    ollama?.finish()
    const done = await until(({ state }) => state === 'installed')
    assert.equal(done.runtimeBytes, undefined)
  })

  it('stops getting Ollama when nobody waits for it any more', async () => {
    await llm.download(MODEL)
    await llm.download(OTHER)
    await llm.cancelDownload(MODEL)
    assert.equal(fake.signal?.aborted, false)
    await llm.cancelDownload(OTHER)
    assert.equal(fake.signal?.aborted, true)
    const after = await statusOf()
    assert.equal(after.state, 'not-installed')
    assert.equal(after.problem, undefined)
  })

  for (const [error, problem] of [
    ['ENOSPC: no space left on device, write', 'disk-full'],
    ['HTTP 404 for https://github.com/…', 'download-failed']
  ] as const)
    it(`says why Ollama could not be got: ${problem}`, async () => {
      await llm.download(MODEL)
      fake.finish(error)
      const failed = await until(({ state }) => state !== 'downloading')
      assert.equal(failed.state, 'not-installed')
      assert.equal(failed.problem, problem)
    })

  it('is started when it was got before', async () => {
    fake.onDisk = true
    assert.equal((await statusOf()).state, 'not-installed')
    assert.notEqual(ollama, null)
    assert.equal((await statusOf()).runtimeBytes, undefined)
  })

  it('needs Ollama where the app cannot get it', async () => {
    llm = createLocalLlm({ url, runtime: { ...fake, bytes: null } })
    assert.equal((await statusOf()).state, 'no-runtime')
    assert.equal((await statusOf()).runtimeBytes, undefined)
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
