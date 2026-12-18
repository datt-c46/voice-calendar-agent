/**
 * Launches the built Electron app with Chrome DevTools Protocol enabled and drives its renderer like a user
 * (clicks, typing, reading the DOM). The caller supplies a temporary profile root, including on Windows.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import net from 'node:net'
import { join, resolve } from 'node:path'
import { encodeWav } from '../../src/renderer/src/utils/audioEncoder'

export interface LaunchOptions {
  appDir: string
  configHome: string
  env: Record<string, string>
  /** WAV played as the microphone (looped). Silence when omitted: a test never opens the real microphone. */
  fakeMicWav?: string
  /** Start like somebody who opens the app for the first time: with the tour for new users over it. */
  newUser?: boolean
  /** Start with the language asked for, as at the very first start; else it is taken as chosen (Vietnamese). */
  chooseLanguage?: boolean
}

export interface ElectronApp {
  /** Raw Chrome DevTools Protocol call (e.g. Emulation.setDeviceMetricsOverride). */
  cdp<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T>
  evaluate<T = unknown>(expression: string): Promise<T>
  /** Runs in the main process; `electron` is the module of that name. */
  inMain<T = unknown>(expression: string): Promise<T>
  waitFor(expression: string, label: string, timeoutMs?: number): Promise<void>
  text(): Promise<string>
  clickButton(label: string): Promise<void>
  typeCommand(text: string): Promise<void>
  /** Latest real answer: bubble text and the raw agent intent (`data-intent` of its .intent-tag). */
  lastAssistant(): Promise<{ text: string; intent: string }>
  assistantCount(): Promise<number>
  screenshot(path: string): Promise<void>
  logs: string[]
  close(): Promise<void>
}

/** What the assistant has said: not the note that it is still at work. */
const ANSWERS = `[...document.querySelectorAll('.chat-message.assistant')].filter((x) => !x.querySelector('.message-box.is-pending'))`

/** There is another answer than the first `before`, and no further one is awaited. */
export const answeredSince = (before: number): string =>
  `${ANSWERS}.length > ${before} && !document.querySelector('.message-box.is-pending')`

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as net.AddressInfo
      srv.close(() => resolve(port))
    })
  })
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** Keeps the notifications of the app in `window.notices`: a test shows none on the desktop of who runs it. */
const KEEP_NOTICES = `(() => {
  const real = window.Notification
  window.notices = []
  window.Notification = class {
    static get permission() { return real.permission }
    constructor(title, options) {
      window.notices.push(Object.assign(this, { title, ...options, at: Date.now() }))
    }
  }
})()`

/** Before the page is drawn: the user has seen the tour, which would lie over all that a test clicks. */
/** What somebody who has used the app before has done already (`tourSeen`, `languageChosen`), stored before it starts. */
const alreadyDone = (done: Record<string, true>): string => `(() => {
  const key = 'voice-calendar-device'
  const stored = JSON.parse(localStorage.getItem(key) ?? '{}')
  const done = ${JSON.stringify(done)}
  if (Object.keys(done).some((field) => stored[field] !== true))
    localStorage.setItem(key, JSON.stringify({ ...stored, ...done }))
})()`

/** One second without a sound. */
function silentWav(folder: string): string {
  const path = resolve(folder, 'silence.wav')
  mkdirSync(folder, { recursive: true })
  writeFileSync(path, Buffer.from(encodeWav(new Float32Array(16_000))))
  return path
}

/**
 * A copy of a PCM WAV clip followed by silence. The fake microphone plays its file in a loop, and the app only takes
 * speech as finished after a pause, which a clip that starts again at once never has.
 */
export function clipWithPause(source: string, folder: string, seconds = 2): string {
  const wav = readFileSync(source)
  const chunks: Buffer[] = []
  let pause: Buffer | null = null
  for (let at = 12; at + 8 <= wav.length;) {
    const id = wav.toString('latin1', at, at + 4)
    const size = wav.readUInt32LE(at + 4)
    const body = wav.subarray(at + 8, at + 8 + size)
    at += 8 + size + (size % 2)
    if (id === 'fmt ') {
      const frame = body.readUInt16LE(12)
      pause = Buffer.alloc(Math.round((body.readUInt32LE(8) * seconds) / frame) * frame)
    }
    const data = id === 'data' && pause ? Buffer.concat([body, pause]) : body
    const head = Buffer.alloc(8)
    head.write(id, 'latin1')
    head.writeUInt32LE(data.length, 4)
    chunks.push(head, data, Buffer.alloc(data.length % 2))
  }
  if (!pause) throw new Error(`${source} is not a WAV file`)
  const riff = Buffer.alloc(12)
  riff.write('RIFF', 'latin1')
  riff.writeUInt32LE(4 + chunks.reduce((sum, chunk) => sum + chunk.length, 0), 4)
  riff.write('WAVE', 8, 'latin1')
  const path = resolve(folder, 'speech-then-pause.wav')
  mkdirSync(folder, { recursive: true })
  writeFileSync(path, Buffer.concat([riff, ...chunks]))
  return path
}

type SendCdp = <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>

/** One DevTools connection; `onEvent` gets everything that is not an answer. */
async function connect(
  url: string,
  onEvent: (method: string, params: Record<string, unknown>) => void = () => undefined
): Promise<{ send: SendCdp; close: () => void }> {
  const ws = new WebSocket(url)
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), { once: true })
    ws.addEventListener('error', () => reject(new Error('CDP connection failed')), { once: true })
  })
  let seq = 0
  const pending = new Map<number, (m: { result?: unknown; error?: { message: string } }) => void>()
  ws.addEventListener('message', (event) => {
    const m = JSON.parse(String(event.data)) as {
      id?: number
      method?: string
      params?: Record<string, unknown>
      result?: unknown
      error?: { message: string }
    }
    if (m.id !== undefined) {
      pending.get(m.id)?.(m)
      pending.delete(m.id)
    } else if (m.method) {
      onEvent(m.method, m.params ?? {})
    }
  })
  const send: SendCdp = <T>(method: string, params: Record<string, unknown> = {}) =>
    new Promise<T>((resolve, reject) => {
      const id = ++seq
      pending.set(id, (m) =>
        m.error ? reject(new Error(m.error.message)) : resolve(m.result as T)
      )
      ws.send(JSON.stringify({ id, method, params }))
    })
  return { send, close: () => ws.close() }
}

async function evaluateWith<T>(
  send: SendCdp,
  expression: string,
  params: Record<string, unknown> = {}
): Promise<T> {
  const r = await send<{ result: { value?: T }; exceptionDetails?: unknown }>('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    ...params
  })
  if (r.exceptionDetails) throw new Error(`evaluate failed: ${JSON.stringify(r.exceptionDetails)}`)
  return r.result.value as T
}

export async function launchApp(o: LaunchOptions): Promise<ElectronApp> {
  const electronBin = createRequire(join(o.appDir, 'package.json'))('electron') as unknown as string
  const port = await freePort()
  const args = [
    `--user-data-dir=${resolve(o.configHome, 'voice-calendar-agent')}`,
    `--remote-debugging-port=${port}`,
    '--inspect=127.0.0.1:0',
    '--mute-audio',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${o.fakeMicWav ?? silentWav(o.configHome)}`,
    '.'
  ]
  const proc: ChildProcess = spawn(electronBin, args, {
    cwd: o.appDir,
    env: {
      ...process.env,
      XDG_CONFIG_HOME: o.configHome,
      VOICE_CALENDAR_OLLAMA_URL: 'http://127.0.0.1:9', // never the Ollama of the person running the tests
      VOICE_CALENDAR_OLLAMA_DOWNLOAD_URL: 'http://127.0.0.1:9/ollama.tar.zst', // nor 1.7 GB from GitHub
      ...o.env
    },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let output = ''
  proc.stdout?.on('data', (d: Buffer) => (output += d.toString()))
  proc.stderr?.on('data', (d: Buffer) => (output += d.toString()))

  let wsUrl: string | undefined
  for (let i = 0; i < 80 && !wsUrl; i++) {
    if (proc.exitCode !== null)
      throw new Error(`Electron exited (${proc.exitCode}):\n${output.slice(-2000)}`)
    try {
      const targets = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as Array<{
        type: string
        url: string
        webSocketDebuggerUrl: string
      }>
      wsUrl = targets.find(
        (t) => t.type === 'page' && !t.url.startsWith('devtools://')
      )?.webSocketDebuggerUrl
    } catch {
      // not up yet
    }
    if (!wsUrl) await sleep(250)
  }
  if (!wsUrl) throw new Error(`no renderer page via CDP:\n${output.slice(-2000)}`)

  const logs: string[] = []
  const renderer = await connect(wsUrl, (method, params) => {
    if (method === 'Runtime.consoleAPICalled') {
      const args = (params['args'] ?? []) as Array<{ value?: unknown; description?: string }>
      logs.push(`[${params['type']}] ${args.map((a) => a.value ?? a.description).join(' ')}`)
    } else if (method === 'Runtime.exceptionThrown') {
      logs.push(`[exception] ${JSON.stringify(params['exceptionDetails'])}`)
    }
  })
  const { send } = renderer
  await send('Runtime.enable')
  await send('Page.enable')
  const evaluate = <T>(expression: string): Promise<T> => evaluateWith<T>(send, expression)
  await send('Page.addScriptToEvaluateOnNewDocument', { source: KEEP_NOTICES })
  await evaluate(KEEP_NOTICES)
  const done = {
    ...(o.newUser ? {} : { tourSeen: true as const }),
    ...(o.chooseLanguage ? {} : { languageChosen: true as const })
  }
  if (Object.keys(done).length > 0) {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: alreadyDone(done) })
    const firstLoad = await evaluate<number>('performance.timeOrigin')
    await send('Page.reload')
    const loadedAgain = `performance.timeOrigin !== ${firstLoad} && document.readyState === 'complete'`
    // While the page changes there is nothing to ask.
    for (let i = 0; !(await evaluate<boolean>(loadedAgain).catch(() => false)); i++) {
      if (i === 400) throw new Error('the page did not load again')
      await sleep(50)
    }
  }

  let main: Promise<{ send: SendCdp; close: () => void }> | undefined
  const connectMain = (): NonNullable<typeof main> => {
    const url = /Debugger listening on (ws:\S+)/.exec(output)?.[1]
    if (!url) throw new Error(`the main process has no inspector:\n${output.slice(-2000)}`)
    return connect(url)
  }

  const app: ElectronApp = {
    cdp: send,
    evaluate,
    async inMain<T>(expression: string) {
      const { send: ask } = await (main ??= connectMain())
      return evaluateWith<T>(ask, `((electron) => ${expression})(require('electron'))`, {
        includeCommandLineAPI: true // brings `require`
      })
    },
    logs,
    async waitFor(expression, label, timeoutMs = 20_000) {
      const end = Date.now() + timeoutMs
      while (Date.now() < end) {
        if (await evaluate<boolean>(`!!(${expression})`)) return
        await sleep(150)
      }
      throw new Error(`timed out waiting for: ${label}\n--- page text ---\n${await app.text()}`)
    },
    text: () => evaluate<string>('document.body.innerText'),
    async clickButton(label) {
      const clicked = await evaluate<boolean>(`(() => {
        const b = [...document.querySelectorAll('button')].find((x) => x.innerText.includes(${JSON.stringify(label)}) && !x.disabled)
        if (!b) return false
        b.click()
        return true
      })()`)
      if (!clicked)
        throw new Error(`no enabled button "${label}"\n--- page text ---\n${await app.text()}`)
    },
    async typeCommand(text) {
      await app.waitFor(
        `!document.querySelector('.command-input').disabled`,
        'enabled command input'
      )
      await evaluate(`(() => {
        const input = document.querySelector('.command-input')
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, ${JSON.stringify(text)})
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })()`)
      await app.waitFor(`!document.querySelector('.send-btn').disabled`, 'enabled send button')
      await evaluate(`document.querySelector('.input-footer form').requestSubmit()`)
    },
    lastAssistant: () =>
      evaluate(`(() => {
        const m = ${ANSWERS}.at(-1)
        return { text: m?.querySelector('.message-bubble')?.innerText ?? '', intent: m?.querySelector('.intent-tag')?.dataset.intent ?? '' }
      })()`),
    assistantCount: () => evaluate<number>(`${ANSWERS}.length`),
    async screenshot(path) {
      const r = await send<{ data: string }>('Page.captureScreenshot', { format: 'png' })
      writeFileSync(path, Buffer.from(r.data, 'base64'))
    },
    async close() {
      renderer.close()
      await main?.then((connection) => connection.close()).catch(() => undefined)
      if (proc.exitCode !== null) return
      await new Promise<void>((resolve) => {
        proc.once('exit', () => resolve())
        proc.kill('SIGTERM')
        setTimeout(() => proc.kill('SIGKILL'), 5_000).unref()
      })
    }
  }
  return app
}
