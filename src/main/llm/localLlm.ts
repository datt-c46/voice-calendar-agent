/**
 * The language models on the user's own computer, run by Ollama (https://ollama.com). The main process talks to it on
 * loopback, so they are this computer's models even when voice-backend runs somewhere else, and nothing said leaves the
 * machine for it.
 */
import type { ChatLine, LlmRequest } from '../../shared/backend'
import type { LocalLlmProblem, LocalLlmStatusDTO, LocalLlmTestDTO } from '../../shared/ipc'
import { LOCAL_MODELS, type LocalModelId } from '../../shared/localModels'
import type { OllamaRuntime } from './ollamaRuntime'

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
 * Qwen comes with a penalty of 1.5 on every word it has used already. It then avoided code, which repeats itself, and
 * put Chinese words into Vietnamese sentences.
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
  /** Of each of `LOCAL_MODELS`, in that order. */
  status(): Promise<LocalLlmStatusDTO[]>
  /** Starts the download (or goes on with it); `status` tells how far it is. */
  download(model: LocalModelId): Promise<LocalLlmStatusDTO[]>
  cancelDownload(model: LocalModelId): Promise<LocalLlmStatusDTO[]>
  remove(model: LocalModelId): Promise<LocalLlmStatusDTO[]>
  /** `yields`: nobody waits for the answer, so any other question goes first and ends this one. */
  ask(
    model: LocalModelId,
    request: LlmRequest,
    options?: { yields?: boolean }
  ): Promise<LocalAnswer>
  /** Goes on with a conversation in plain words; null: no usable answer. */
  talk(model: LocalModelId, messages: readonly ChatLine[]): Promise<string | null>
  /** Asks the model one short question, whether it is turned on or not. Never throws. */
  test(model: LocalModelId, question: string): Promise<LocalLlmTestDTO>
  /** Ends a question that yields: this computer is needed for something the user waits for. */
  giveWay(): void
  /**
   * Reads this model into memory now (again after a download), so that the first question does not wait for it, and lets
   * go of the one before; called again, it stays there longer. null: none is needed. Never throws.
   */
  keepReady(model: LocalModelId | null): Promise<void>
}

export interface LocalLlmDeps {
  url?: string
  fetch?: typeof fetch
  answerTimeoutMs?: number
  log?: (message: string, error?: unknown) => void
  /** Ollama of the app's own, for a computer that has none. */
  runtime?: OllamaRuntime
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
  /** The size of the model until Ollama names its files. */
  expected: number
  /** Ollama comes first with this download. */
  withRuntime: boolean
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
  const downloads = new Map<LocalModelId, Download>()
  /** Why the last download of a model ended early; a new one clears it. */
  const problems = new Map<LocalModelId, LocalLlmProblem>()
  /** Questions that the user waits for. */
  let urgent = 0
  /** Ends the question that nobody waits for. */
  let yielding: AbortController | null = null
  /** The model that is to be in memory before it is asked. */
  let wanted: LocalModelId | null = null
  const loading = new Map<LocalModelId, Promise<void>>()
  const runtime = deps.runtime
  /** Ollama of the app's own, while it is being downloaded for one model or more. */
  let installing: { done: Promise<void>; abort: AbortController } | null = null
  const runtimeBytes = { done: 0, total: runtime?.bytes ?? 0 }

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

  /** The names of the models Ollama has (`tags`) or holds in memory (`ps`); null: it is not running. */
  async function names(of: 'tags' | 'ps'): Promise<Set<unknown> | null> {
    try {
      const res = await call('GET', `/api/${of}`, undefined, AbortSignal.timeout(QUICK_TIMEOUT_MS))
      const list: unknown = await res.json()
      if (!isRecord(list) || !Array.isArray(list['models'])) return null
      return new Set(list['models'].map((item) => (isRecord(item) ? item['name'] : undefined)))
    } catch {
      return null
    }
  }

  /** Ollama's list of models; the app's own Ollama is started first when it is there but not running. */
  async function tags(): Promise<Set<unknown> | null> {
    const installed = await names('tags')
    if (installed || installing || !runtime?.installed() || !(await runtime.start()))
      return installed
    return names('tags')
  }

  async function status(): Promise<LocalLlmStatusDTO[]> {
    const installed = await tags()
    // Ollama lists a model once it has all of it, even when the end of its answer is late or lost.
    for (const [id, download] of downloads)
      if (installed?.has(id) && download.percent >= 99) {
        downloads.delete(id)
        download.abort.abort()
        if (wanted === id) void load(id)
      }
    const canInstall = installed === null && !!runtime?.bytes && !runtime.installed()
    const some = LOCAL_MODELS.some(({ id }) => installed?.has(id))
    const inMemory = some ? await names('ps') : null
    return LOCAL_MODELS.map(({ id, name, bytes }): LocalLlmStatusDTO => {
      const model = { id, model: name, bytes }
      const download = downloads.get(id)
      if (download)
        return {
          ...model,
          state: 'downloading',
          percent: download.percent,
          ...(download.withRuntime ? { runtimeBytes: runtimeBytes.total } : {})
        }
      if (canInstall) {
        const problem = problems.get(id)
        return {
          ...model,
          state: 'not-installed',
          runtimeBytes: runtimeBytes.total,
          ...(problem ? { problem } : {})
        }
      }
      if (installed === null) return { ...model, state: 'no-runtime' }
      if (installed.has(id)) {
        const memory = loading.has(id) ? 'loading' : inMemory?.has(id) ? 'loaded' : 'empty'
        return { ...model, state: 'installed', memory }
      }
      const problem = problems.get(id)
      return { ...model, state: 'not-installed', ...(problem ? { problem } : {}) }
    })
  }

  /** Never backwards: files found later add to the total. 100 only when it is all there and checked. */
  function progress(current: Download, line: Record<string, unknown>): void {
    const { digest, total, completed } = line
    if (typeof digest !== 'string' || typeof total !== 'number' || total <= 0) return
    current.files.set(digest, {
      total,
      completed: typeof completed === 'number' ? Math.min(completed, total) : 0
    })
    refresh(current)
  }

  function refresh(current: Download): void {
    const files = [...current.files.values()]
    let done = files.reduce((sum, file) => sum + file.completed, 0)
    let all = files.length ? files.reduce((sum, file) => sum + file.total, 0) : current.expected
    if (current.withRuntime) {
      done += runtimeBytes.done
      all += runtimeBytes.total
    }
    if (all <= 0) return
    current.percent = Math.max(current.percent, Math.min(99, Math.floor((done / all) * 100)))
  }

  /** Downloads Ollama of the app's own once, for all the models that wait for it, and starts it. */
  async function getRuntime(current: Download): Promise<void> {
    if (!runtime) throw new Error('no Ollama')
    if (!installing) {
      const abort = new AbortController()
      runtimeBytes.done = 0
      const done = runtime
        .install((bytes, total) => {
          runtimeBytes.done = bytes
          runtimeBytes.total = total
          for (const download of downloads.values()) if (download.withRuntime) refresh(download)
        }, abort.signal)
        .finally(() => (installing = null))
      installing = { done, abort }
    }
    await installing.done
    if (current.abort.signal.aborted) return
    if (!(await runtime.start())) throw new Error('Ollama did not start')
  }

  async function pull(model: LocalModelId, current: Download): Promise<void> {
    try {
      if (current.withRuntime) await getRuntime(current)
      if (current.abort.signal.aborted) return
      const res = await call('POST', '/api/pull', { model }, current.abort.signal)
      if (!res.body) throw new Error('empty answer')
      let finished = false
      for await (const line of jsonLines(res.body)) {
        if (!isRecord(line)) continue
        if (typeof line['error'] === 'string') throw new Error(line['error'])
        if (line['status'] === 'success') {
          finished = true
          break
        }
        progress(current, line)
      }
      if (!finished) throw new Error('the download ended early')
      if (wanted === model && downloads.get(model) === current) void load(model)
    } catch (error) {
      if (current.abort.signal.aborted) return
      problems.set(model, problemOf(error))
      deps.log?.('[llm] download failed', error)
    } finally {
      if (downloads.get(model) === current) downloads.delete(model)
    }
  }

  /** Without a prompt Ollama only loads (or, with `keep_alive` 0, unloads) the model. */
  async function memory(
    model: LocalModelId,
    keepAlive: string | number,
    timeoutMs: number
  ): Promise<void> {
    try {
      const body = { model, keep_alive: keepAlive, options: MODEL_OPTIONS }
      await call('POST', '/api/generate', body, AbortSignal.timeout(timeoutMs))
    } catch (error) {
      // Not installed (yet): there is nothing to load.
      if (!(error instanceof OllamaError && error.status === 404))
        deps.log?.(keepAlive === 0 ? '[llm] could not unload' : '[llm] could not load', error)
    }
  }

  function load(model: LocalModelId): Promise<void> {
    const before = loading.get(model)
    if (before) return before
    const now = memory(model, KEEP_ALIVE, LOAD_TIMEOUT_MS).finally(() => loading.delete(model))
    loading.set(model, now)
    return now
  }

  /** Unless it is wanted again by the time it has been read. */
  async function letGo(model: LocalModelId): Promise<void> {
    await loading.get(model)
    if (wanted !== model) await memory(model, 0, QUICK_TIMEOUT_MS)
  }

  /** `stop` ends the question before its answer. */
  async function answerTo(
    model: LocalModelId,
    request: LlmRequest,
    stop?: AbortSignal
  ): Promise<LocalAnswer> {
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
  async function say(
    model: LocalModelId,
    messages: readonly ChatLine[],
    keepAlive: string
  ): Promise<string | null> {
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

    async talk(model, messages) {
      if (downloads.has(model)) return null
      try {
        return await urgently(() => say(model, messages, KEEP_ALIVE))
      } catch (error) {
        deps.log?.('[llm] no answer', error)
        return null
      }
    },

    async test(model, question) {
      const startedAt = Date.now()
      const installed = await tags()
      if (!installed) return { ok: false, reason: 'no-runtime' }
      if (!installed.has(model) || downloads.has(model))
        return { ok: false, reason: 'not-installed' }
      try {
        const keepAlive = wanted === model ? KEEP_ALIVE : TEST_KEEP_ALIVE
        const line: ChatLine = { role: 'user', content: question }
        const reply = await urgently(() => say(model, [line], keepAlive))
        if (reply !== null) return { ok: true, reply, milliseconds: Date.now() - startedAt }
      } catch (error) {
        deps.log?.('[llm] the test failed', error)
      }
      return { ok: false, reason: 'no-answer' }
    },

    async keepReady(model) {
      const before = wanted
      wanted = model
      const rest = before !== null && before !== model ? letGo(before) : undefined
      if (rest) yielding?.abort()
      // One that is being downloaded is loaded when it has arrived.
      await Promise.all([rest, model && !downloads.has(model) ? load(model) : undefined])
    },

    async download(model) {
      if (downloads.has(model)) return status()
      const installed = await tags()
      const withRuntime = installed === null && !!runtime?.bytes && !runtime.installed()
      if ((!installed && !withRuntime) || installed?.has(model) || downloads.has(model))
        return status()
      problems.delete(model)
      const expected = LOCAL_MODELS.find(({ id }) => id === model)?.bytes ?? 0
      const download: Download = {
        abort: new AbortController(),
        files: new Map(),
        percent: 0,
        expected,
        withRuntime
      }
      downloads.set(model, download)
      void pull(model, download)
      return status()
    },

    async cancelDownload(model) {
      downloads.get(model)?.abort.abort()
      downloads.delete(model)
      // Nobody waits for Ollama any more.
      if (installing && ![...downloads.values()].some(({ withRuntime }) => withRuntime))
        installing.abort.abort()
      return status()
    },

    async remove(model) {
      try {
        await call('DELETE', '/api/delete', { model }, AbortSignal.timeout(REMOVE_TIMEOUT_MS))
      } catch (error) {
        deps.log?.('[llm] could not remove the model', error)
      }
      return status() // says whether it is gone
    },

    giveWay: () => yielding?.abort(),

    async ask(model, request, { yields = false } = {}) {
      if (downloads.has(model)) return { installed: false }
      if (!yields) return urgently(() => answerTo(model, request))
      if (urgent > 0 || yielding) return INTERRUPTED
      yielding = new AbortController()
      return answerTo(model, request, yielding.signal).finally(() => (yielding = null))
    }
  }
}
