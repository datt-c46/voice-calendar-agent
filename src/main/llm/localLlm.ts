/**
 * A language model on the user's own computer, run by Ollama (https://ollama.com). The main process talks to it on
 * loopback, so it is this computer's model even when voice-backend runs somewhere else, and nothing said leaves the
 * machine for it.
 */
import type { ChatLine, LlmRequest } from '../../shared/backend'
import type { LocalLlmProblem, LocalLlmStatusDTO, LocalLlmTestDTO } from '../../shared/ipc'

/** The one model on offer: small enough for a laptop, and it answers Vietnamese, English and Chinese. */
export const LOCAL_MODEL = { id: 'qwen3.5:4b', name: 'Qwen3.5 4B', bytes: 3_320_000_000 } as const

export const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434'

const QUICK_TIMEOUT_MS = 4_000
/** An answer may still wait for the model to be read from disk. */
const ANSWER_TIMEOUT_MS = 45_000
const LOAD_TIMEOUT_MS = 120_000
const REMOVE_TIMEOUT_MS = 30_000
/** The instructions take about 2000 tokens and the conversation up to 4000; this much costs 150 MB more than half of it. */
const CONTEXT_TOKENS = 8192
/** An answer in JSON. */
const MAX_ANSWER_TOKENS = 500
/** An answer in words: an email, some code. About 15 seconds on a graphics card. */
const MAX_TEXT_TOKENS = 900
/** How long the model stays in memory after it was last asked for. */
const KEEP_ALIVE = '10m'
/** The same for a model that was only tried out. */
const TEST_KEEP_ALIVE = '1m'
/** Ollama starts the model again when these change, so loading and asking send the same. */
const MODEL_OPTIONS = { num_ctx: CONTEXT_TOKENS }
/**
 * The model comes with a penalty of 1.5 on every word it has used already. It then avoided code, which repeats itself,
 * and put Chinese words into Vietnamese sentences.
 */
const ANSWER_OPTIONS = { ...MODEL_OPTIONS, presence_penalty: 0 }

/**
 * `installed: false`: there is nothing to ask. `null` ⇒ asked, but without a usable answer. `interrupted`: the question
 * gave way to something more urgent, ask it again later.
 */
export type LocalAnswer =
  | { installed: false }
  | { installed: true; answer: Record<string, unknown> | null; interrupted?: true }

const INTERRUPTED: LocalAnswer = { installed: true, answer: null, interrupted: true }

export interface LocalLlm {
  status(): Promise<LocalLlmStatusDTO>
  /** Starts the download (or goes on with it); `status` tells how far it is. */
  download(): Promise<LocalLlmStatusDTO>
  cancelDownload(): Promise<LocalLlmStatusDTO>
  remove(): Promise<LocalLlmStatusDTO>
  /** `yields`: nobody waits for the answer, so any other question goes first and ends this one. */
  ask(request: LlmRequest, options?: { yields?: boolean }): Promise<LocalAnswer>
  /** Goes on with a conversation in plain words; null: no usable answer. */
  talk(messages: readonly ChatLine[]): Promise<string | null>
  /** Asks the model one short question, whether it is turned on or not. Never throws. */
  test(question: string): Promise<LocalLlmTestDTO>
  /** Ends a question that yields: this computer is needed for something the user waits for. */
  giveWay(): void
  /**
   * `true`: reads the model into memory now (again after a download), so that the first question does not wait for it;
   * called again, it stays there longer. `false`: lets it go. Never throws.
   */
  keepReady(wanted: boolean): Promise<void>
}

export interface LocalLlmDeps {
  url?: string
  fetch?: typeof fetch
  answerTimeoutMs?: number
  log?: (message: string, error?: unknown) => void
}

/** Only this computer: the address may come from the environment, what the user says must not leave for it. */
export function ollamaUrl(env: Record<string, string | undefined>): string {
  const raw = env['VOICE_CALENDAR_OLLAMA_URL']?.trim()
  if (!raw) return DEFAULT_OLLAMA_URL
  try {
    const url = new URL(raw)
    if (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
      return url.origin
  } catch {
    // not a URL: the default
  }
  return DEFAULT_OLLAMA_URL
}

interface Download {
  abort: AbortController
  /** Bytes per file of the model; Ollama names a file when it gets to it. */
  files: Map<string, { total: number; completed: number }>
  percent: number
}

class OllamaError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
    this.name = 'OllamaError'
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

function problemOf(error: unknown): LocalLlmProblem {
  const message = error instanceof Error ? error.message : String(error)
  if (/no space|disk (?:is )?full|not enough (?:disk )?space/i.test(message)) return 'disk-full'
  if (/newer version|requires.*version|unsupported|unknown model architecture/i.test(message))
    return 'outdated'
  return 'download-failed'
}

/** The lines of a newline-delimited JSON stream. */
async function* jsonLines(body: ReadableStream<Uint8Array>): AsyncGenerator<unknown> {
  const decoder = new TextDecoder()
  let rest = ''
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    rest += decoder.decode(chunk, { stream: true })
    const lines = rest.split('\n')
    rest = lines.pop() ?? ''
    for (const line of lines) if (line.trim()) yield JSON.parse(line)
  }
  if (rest.trim()) yield JSON.parse(rest)
}

/** An answer that ran out of room ends after its last whole sentence or line; code that is still open is closed. */
export function shortened(text: string): string {
  if ((text.match(/^\s*```/gm)?.length ?? 0) % 2 === 1) {
    const whole = text.slice(0, text.lastIndexOf('\n'))
    return `${whole}\n\`\`\`\n…`
  }
  const ends = [...text.matchAll(/[.!?](?=\s)|[。！？]|\n/g)]
  const last = ends.at(-1)?.index
  return `${(last ? text.slice(0, last + 1) : text).trimEnd()} …`
}

export function createLocalLlm(deps: LocalLlmDeps = {}): LocalLlm {
  const url = deps.url ?? DEFAULT_OLLAMA_URL
  const fetchImpl = deps.fetch ?? fetch
  const answerTimeoutMs = deps.answerTimeoutMs ?? ANSWER_TIMEOUT_MS
  const model = LOCAL_MODEL.id
  let download: Download | null = null
  /** Why the last download ended early; a new one clears it. */
  let problem: LocalLlmProblem | null = null
  /** Questions that the user waits for. */
  let urgent = 0
  /** Ends the question that nobody waits for. */
  let yielding: AbortController | null = null
  /** The model is to be in memory before it is asked. */
  let wanted = false
  let loading: Promise<void> | null = null

  async function call(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body: unknown,
    signal: AbortSignal
  ): Promise<Response> {
    const res = await fetchImpl(url + path, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      signal
    })
    if (res.ok) return res
    const answer: unknown = await res.json().catch(() => null)
    const reason = isRecord(answer) && typeof answer['error'] === 'string' ? answer['error'] : ''
    throw new OllamaError(res.status, reason || `HTTP ${res.status}`)
  }

  /** null: Ollama is not running (or something else answers there). */
  async function installed(): Promise<boolean | null> {
    try {
      const res = await call('GET', '/api/tags', undefined, AbortSignal.timeout(QUICK_TIMEOUT_MS))
      const list: unknown = await res.json()
      if (!isRecord(list) || !Array.isArray(list['models'])) return null
      return list['models'].some((item) => isRecord(item) && item['name'] === model)
    } catch {
      return null
    }
  }

  /** The model is in memory, so it answers at once. */
  async function loaded(): Promise<boolean> {
    try {
      const res = await call('GET', '/api/ps', undefined, AbortSignal.timeout(QUICK_TIMEOUT_MS))
      const list: unknown = await res.json()
      if (!isRecord(list) || !Array.isArray(list['models'])) return false
      return list['models'].some((item) => isRecord(item) && item['name'] === model)
    } catch {
      return false
    }
  }

  const dto = (state: LocalLlmStatusDTO['state'], percent?: number): LocalLlmStatusDTO => ({
    state,
    model: LOCAL_MODEL.name,
    bytes: LOCAL_MODEL.bytes,
    ...(percent === undefined ? {} : { percent }),
    ...(problem && state === 'not-installed' ? { problem } : {})
  })

  async function status(): Promise<LocalLlmStatusDTO> {
    if (download) return dto('downloading', download.percent)
    const found = await installed()
    if (download) return dto('downloading', (download as Download).percent)
    if (found)
      return {
        ...dto('installed'),
        memory: loading ? 'loading' : (await loaded()) ? 'loaded' : 'empty'
      }
    return dto(found === null ? 'no-runtime' : 'not-installed')
  }

  /** Never backwards: files found later add to the total. 100 only when it is all there and checked. */
  function progress(current: Download, line: Record<string, unknown>): void {
    const { digest, total, completed } = line
    if (typeof digest !== 'string' || typeof total !== 'number' || total <= 0) return
    current.files.set(digest, {
      total,
      completed: typeof completed === 'number' ? Math.min(completed, total) : 0
    })
    const files = [...current.files.values()]
    const done = files.reduce((sum, file) => sum + file.completed, 0)
    const all = files.reduce((sum, file) => sum + file.total, 0)
    current.percent = Math.max(current.percent, Math.min(99, Math.floor((done / all) * 100)))
  }

  async function pull(current: Download): Promise<void> {
    try {
      const res = await call('POST', '/api/pull', { model }, current.abort.signal)
      if (!res.body) throw new Error('empty answer')
      let finished = false
      for await (const line of jsonLines(res.body)) {
        if (!isRecord(line)) continue
        if (typeof line['error'] === 'string') throw new Error(line['error'])
        if (line['status'] === 'success') finished = true
        else progress(current, line)
      }
      if (!finished) throw new Error('the download ended early')
      if (wanted && download === current) void load()
    } catch (error) {
      if (current.abort.signal.aborted) return
      problem = problemOf(error)
      deps.log?.('[llm] download failed', error)
    } finally {
      if (download === current) download = null
    }
  }

  /** Without a prompt Ollama only loads (or, with `keep_alive` 0, unloads) the model. */
  async function memory(keepAlive: string | number, timeoutMs: number): Promise<void> {
    try {
      const body = { model, keep_alive: keepAlive, options: MODEL_OPTIONS }
      await call('POST', '/api/generate', body, AbortSignal.timeout(timeoutMs))
    } catch (error) {
      // Not installed (yet): there is nothing to load.
      if (!(error instanceof OllamaError && error.status === 404))
        deps.log?.(keepAlive === 0 ? '[llm] could not unload' : '[llm] could not load', error)
    }
  }

  function load(): Promise<void> {
    loading ??= memory(KEEP_ALIVE, LOAD_TIMEOUT_MS).finally(() => (loading = null))
    return loading
  }

  /** `stop` ends the question before its answer. */
  async function answerTo(request: LlmRequest, stop?: AbortSignal): Promise<LocalAnswer> {
    const timeout = AbortSignal.timeout(answerTimeoutMs)
    try {
      // Not /api/chat: that one ignores `format` while `think` is off (ollama/ollama#14645).
      const res = await call(
        'POST',
        '/api/generate',
        {
          model,
          stream: false,
          think: false,
          keep_alive: KEEP_ALIVE,
          format: request.jsonSchema,
          system: request.system,
          prompt: request.prompt,
          options: { ...ANSWER_OPTIONS, temperature: 0, num_predict: MAX_ANSWER_TOKENS }
        },
        stop ? AbortSignal.any([timeout, stop]) : timeout
      )
      const body: unknown = await res.json()
      const answer: unknown = JSON.parse(String(isRecord(body) ? body['response'] : ''))
      return { installed: true, answer: isRecord(answer) ? answer : null }
    } catch (error) {
      if (stop?.aborted) return INTERRUPTED
      if (error instanceof OllamaError && error.status === 404) return { installed: false }
      // The message itself is never logged.
      deps.log?.('[llm] no answer', error instanceof SyntaxError ? 'not JSON' : error)
      return { installed: true, answer: null }
    }
  }

  /** The model's next words in a conversation. Throws what Ollama has against it. */
  async function say(messages: readonly ChatLine[], keepAlive: string): Promise<string | null> {
    const res = await call(
      'POST',
      '/api/chat',
      {
        model,
        stream: false,
        think: false,
        keep_alive: keepAlive,
        messages,
        options: { ...ANSWER_OPTIONS, temperature: 0.3, num_predict: MAX_TEXT_TOKENS }
      },
      AbortSignal.timeout(answerTimeoutMs)
    )
    const body: unknown = await res.json()
    const message = isRecord(body) ? body['message'] : null
    const said = isRecord(message) ? String(message['content'] ?? '').trim() : ''
    if (said === '') return null
    return isRecord(body) && body['done_reason'] === 'length' ? shortened(said) : said
  }

  /** The user waits for it: what can wait gives way. */
  async function urgently<T>(answer: () => Promise<T>): Promise<T> {
    yielding?.abort()
    urgent++
    try {
      return await answer()
    } finally {
      urgent--
    }
  }

  return {
    status,

    async talk(messages) {
      if (download) return null
      try {
        return await urgently(() => say(messages, KEEP_ALIVE))
      } catch (error) {
        deps.log?.('[llm] no answer', error)
        return null
      }
    },

    async test(question) {
      const startedAt = Date.now()
      const found = download ? false : await installed()
      if (!found) return { ok: false, reason: found === null ? 'no-runtime' : 'not-installed' }
      try {
        const keepAlive = wanted ? KEEP_ALIVE : TEST_KEEP_ALIVE
        const reply = await urgently(() => say([{ role: 'user', content: question }], keepAlive))
        if (reply !== null) return { ok: true, reply, milliseconds: Date.now() - startedAt }
      } catch (error) {
        deps.log?.('[llm] the test failed', error)
      }
      return { ok: false, reason: 'no-answer' }
    },

    async keepReady(on) {
      wanted = on
      if (!on) yielding?.abort()
      if (download) return // loaded when it has arrived
      if (on) return load()
      await loading
      if (!wanted) await memory(0, QUICK_TIMEOUT_MS)
    },

    async download() {
      if (download) return status()
      const found = await installed()
      if (found !== false || download) return status()
      problem = null
      download = { abort: new AbortController(), files: new Map(), percent: 0 }
      void pull(download)
      return status()
    },

    async cancelDownload() {
      download?.abort.abort()
      download = null
      return status()
    },

    async remove() {
      try {
        await call('DELETE', '/api/delete', { model }, AbortSignal.timeout(REMOVE_TIMEOUT_MS))
      } catch (error) {
        deps.log?.('[llm] could not remove the model', error)
      }
      return status() // says whether it is gone
    },

    giveWay: () => yielding?.abort(),

    async ask(request, { yields = false } = {}) {
      if (download) return { installed: false }
      if (!yields) return urgently(() => answerTo(request))
      if (urgent > 0 || yielding) return INTERRUPTED
      yielding = new AbortController()
      return answerTo(request, yielding.signal).finally(() => (yielding = null))
    }
  }
}
