/**
 * Checks a packaged app: the speech models and the native module are in it and work together, and its window opens with
 * the app in it.
 * Run: node scripts/check-package.mjs <executable of the app> [its arguments]
 */
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { promisify } from 'node:util'

const PORT = 9357
const app = resolve(process.argv[2] ?? '')
const options = process.argv.slice(3)
const resources = join(dirname(app), 'resources')

/** Runs in the app's own Node: the speech model listens to a second of silence, and may say what it likes about it. */
const LISTEN = `
  const { join } = require('node:path')
  const [, resources] = process.argv
  const sherpa = require(join(resources, 'app.asar/node_modules/sherpa-onnx-node'))
  const model = (name) => join(resources, 'app.asar.unpacked/resources/stt-vi', name)
  const recognizer = new sherpa.OfflineRecognizer({
    modelConfig: {
      transducer: {
        encoder: model('encoder.int8.onnx'),
        decoder: model('decoder.onnx'),
        joiner: model('joiner.int8.onnx')
      },
      tokens: model('tokens.txt')
    }
  })
  const stream = recognizer.createStream()
  stream.acceptWaveform({ sampleRate: 16000, samples: new Float32Array(16000) })
  recognizer.decode(stream)
  console.log('heard:' + JSON.stringify(recognizer.getResult(stream).text))
`
const { stdout } = await promisify(execFile)(app, ['-e', LISTEN, resources], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
})
if (!/heard:".*"/.test(stdout)) throw new Error(`The speech model does not work: ${stdout}`)
console.log('ok  the speech model works')

/* eslint-disable @typescript-eslint/explicit-function-return-type */
/** Whether the app is drawn in its window; the debugging port tells. */
async function isDrawn() {
  const signal = AbortSignal.timeout(5000)
  const pages = await (await fetch(`http://127.0.0.1:${PORT}/json/list`, { signal })).json()
  const page = pages.find(({ type }) => type === 'page')
  if (!page) return false
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  try {
    await once(socket, 'open', { signal })
    const expression = `document.querySelector('.command-input') !== null`
    socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression } }))
    const [{ data }] = await once(socket, 'message', { signal })
    return JSON.parse(data).result?.result?.value === true
  } finally {
    socket.close()
  }
}

const userData = await mkdtemp(join(tmpdir(), 'check-package-'))
const child = spawn(
  app,
  [`--remote-debugging-port=${PORT}`, `--user-data-dir=${userData}`, ...options],
  { stdio: 'inherit' }
)
try {
  let drawn = false
  for (let i = 0; i < 60 && !drawn; i++) {
    await sleep(500)
    if (child.exitCode !== null) throw new Error(`The app ended with code ${child.exitCode}`)
    drawn = await isDrawn().catch(() => false)
  }
  if (!drawn) throw new Error('The app is not drawn in its window after 30 seconds')
  console.log('ok  the app is drawn in its window')
} finally {
  child.kill()
  await sleep(1000)
  await rm(userData, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined)
}
