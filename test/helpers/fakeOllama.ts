/** Ollama's HTTP API on loopback, without any model: what the app asks, and downloads that go as fast as told. */
import http from 'node:http'
import type { AddressInfo } from 'node:net'

const GB = 1_000_000_000

export interface FakeOllama {
  url: string
  installed: Set<string>
  /** Bodies of the questions asked. */
  chats: Array<Record<string, unknown>>
  /** Bodies of the questions for an answer in plain words. */
  talks: Array<Record<string, unknown>>
  /** How many of them were taken back before the answer. */
  takenBack: number
  /** Bodies of the requests to read the model into memory, or (`keep_alive` 0) to let it go. */
  loads: Array<Record<string, unknown>>
  /** The models in memory, and whether there is one; `loaded = false` empties it. */
  inMemory: Set<string>
  loaded: boolean
  /** What the model says next. */
  answer: string
  /** What it says in plain words, and why it stopped: "stop" or "length". */
  words: string
  doneReason: string
  /** An answer takes this long. */
  delayMs: number
  /** Parts of the download, 0 to 1, handed over one by one through `advance`. */
  advance(part: number): void
  /** Ends the download: done, or with this error. */
  finish(error?: string): void
  /** Downloads that are being received right now. */
  readonly pulling: number
  close(): Promise<void>
}

/** `port`: a given one, as the app's own Ollama takes the one the app expects. */
export async function startFakeOllama(port = 0): Promise<FakeOllama> {
  const pulls = new Set<{ model: string; res: http.ServerResponse }>()
  const line = (res: http.ServerResponse, value: unknown): void =>
    void res.write(JSON.stringify(value) + '\n')

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString()
      const body = (raw ? JSON.parse(raw) : {}) as Record<string, unknown>
      const model = String(body['model'] ?? '')
      const json = (status: number, value: unknown): void =>
        void res
          .writeHead(status, { 'content-type': 'application/json' })
          .end(JSON.stringify(value))
      const missing = (): void => json(404, { error: `model '${model}' not found` })
      switch (`${req.method} ${req.url}`) {
        case 'GET /api/tags':
          return json(200, { models: [...fake.installed].map((name) => ({ name })) })
        case 'DELETE /api/delete':
          fake.inMemory.delete(model)
          return fake.installed.delete(model) ? void res.writeHead(200).end() : missing()
        case 'GET /api/ps':
          return json(200, {
            models: [...fake.inMemory].map((name) => ({ name }))
          })
        case 'POST /api/chat': {
          if (!fake.installed.has(model)) return missing()
          // The real one does not heed `format` while `think` is off (ollama/ollama#14645).
          if (body['format'] !== undefined) return json(400, { error: 'use /api/generate' })
          fake.inMemory.add(model)
          fake.talks.push(body)
          const message = { role: 'assistant', content: fake.words }
          const said = { message, done: true, done_reason: fake.doneReason }
          return void setTimeout(() => json(200, said), fake.delayMs)
        }
        case 'POST /api/pull': {
          res.writeHead(200, { 'content-type': 'application/x-ndjson' })
          line(res, { status: 'pulling manifest' })
          const pull = { model, res }
          pulls.add(pull)
          res.on('close', () => pulls.delete(pull))
          return
        }
        case 'POST /api/generate': {
          if (!fake.installed.has(model)) return missing()
          if (body['prompt'] === undefined) {
            fake.loads.push(body)
            const load = body['keep_alive'] !== 0
            if (load) fake.inMemory.add(model)
            else fake.inMemory.delete(model)
            const reason = load ? 'load' : 'unload'
            setTimeout(
              () => json(200, { response: '', done: true, done_reason: reason }),
              fake.delayMs
            )
            return
          }
          fake.inMemory.add(model)
          fake.chats.push(body)
          const answer = { response: fake.answer, done: true }
          const timer = setTimeout(() => json(200, answer), fake.delayMs)
          res.on('close', () => {
            if (res.writableEnded) return
            clearTimeout(timer)
            fake.takenBack++
          })
          return
        }
        default:
          return json(404, { error: 'unknown route' })
      }
    })
  })
  await new Promise<void>((ok) => server.listen(port, '127.0.0.1', ok))

  const fake: FakeOllama = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    installed: new Set(),
    chats: [],
    talks: [],
    takenBack: 0,
    loads: [],
    inMemory: new Set(),
    get loaded() {
      return fake.inMemory.size > 0
    },
    set loaded(_) {
      fake.inMemory.clear()
    },
    answer: '{}',
    words: 'Xin chào!',
    doneReason: 'stop',
    delayMs: 0,
    advance(part) {
      for (const { res } of pulls)
        line(res, { status: 'pulling a1', digest: 'a1', total: 3 * GB, completed: 3 * GB * part })
    },
    finish(error) {
      for (const { model, res } of pulls) {
        if (error) line(res, { error })
        else {
          fake.installed.add(model)
          line(res, { status: 'success' })
        }
        res.end()
      }
    },
    get pulling() {
      return pulls.size
    },
    close: () =>
      new Promise((ok) => {
        server.close(() => ok())
        server.closeAllConnections()
      })
  }
  return fake
}
