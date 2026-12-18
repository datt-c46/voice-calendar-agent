/**
 * The wake phrase through the real app, in each language: Piper says a conversation → fake microphone → VAD →
 * on-device model → agent on a real voice-backend → answer read by Piper. Needs a display, the on-device models
 * (pnpm stt:model) and these settings, named as in voice-backend/.env:
 *   PIPER_BINARY_PATH  the Piper program (voices: voice-backend/models/piper)
 *   WHISPER_STT_URL    a running voice-backend/stt-server, which writes down the English and Chinese commands
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, afterEach, before, describe, it } from 'node:test'
import { promisify } from 'node:util'
import { encodeWav } from '../../src/renderer/src/utils/audioEncoder'
import type { Lang } from '../../src/shared/backend'
import { setLang, text } from '../../src/shared/i18n'
import { DEFAULT_WAKE_PHRASES } from '../../src/shared/wakePhrase'
import { BACKEND_DIR, startE2EBackend, type E2EBackend } from './backendHarness'
import { launchApp, type ElectronApp } from './electronApp'

const APP_DIR = resolve(__dirname, '../..')
const PIPER = process.env['PIPER_BINARY_PATH'] ?? ''
const WHISPER_URL = process.env['WHISPER_STT_URL'] ?? ''
const hasDisplay =
  process.platform !== 'linux' || !!process.env['DISPLAY'] || !!process.env['WAYLAND_DISPLAY']

interface Conversation {
  voice: string
  model: string
  /** Said before the wake phrase, so it must be ignored. */
  before: string
  /** In two halves, with a pause for breath between them. */
  command: readonly [string, string]
  yes: string
  title: string
}

const CONVERSATIONS: Readonly<Record<Lang, Conversation>> = {
  vi: {
    voice: 'vi_VN-vais1000-medium',
    model: 'stt-vi/encoder.int8.onnx',
    before: 'Ngày mai tôi có lịch gì?',
    command: ['đặt lịch họp nhóm', 'lúc chín giờ sáng mai.'],
    // "Vâng, tôi …" is written down by the model on this computer as "Văn tu …" about every other time.
    yes: 'Đồng ý.',
    title: 'họp nhóm'
  },
  en: {
    voice: 'en_US-ljspeech-medium',
    model: 'kws-en-zh/encoder-epoch-13-avg-2-chunk-16-left-64.int8.onnx',
    before: 'What do I have tomorrow?',
    command: ['schedule a team meeting', 'at nine tomorrow morning.'],
    yes: 'Yes, please.',
    title: 'meeting' // the synthetic "team" is sometimes written down as "teen"
  },
  zh: {
    voice: 'zh_CN-huayan-medium',
    model: 'kws-en-zh/encoder-epoch-13-avg-2-chunk-16-left-64.int8.onnx',
    before: '明天我有什么安排？',
    command: ['明天上午九点', '安排小组会议。'],
    yes: '确认。',
    title: '小组会议'
  }
}

const skip = (lang: Lang): string | false => {
  const { voice, model } = CONVERSATIONS[lang]
  if (!hasDisplay) return 'no display'
  if (!existsSync(join(APP_DIR, 'resources', model)))
    return 'the on-device model is not installed (pnpm stt:model)'
  if (!existsSync(PIPER)) return 'PIPER_BINARY_PATH is not set'
  if (!existsSync(join(BACKEND_DIR, 'models/piper', `${voice}.onnx`)))
    return `the Piper voice ${voice} is not installed`
  return lang !== 'vi' && !WHISPER_URL && 'WHISPER_STT_URL is not set'
}

/** Pause in the middle of a command, in seconds. The voice detector takes it for up to 0.2 s longer. */
const BREATH = 0.5

/** Without the silence Piper puts around a sentence, so that a pause is as long as the test says. */
function trimmed(samples: Float32Array, sampleRate: number): Float32Array {
  const loud = (sample: number): boolean => Math.abs(sample) > 0.01
  const margin = Math.round(0.03 * sampleRate)
  return samples.slice(
    Math.max(0, samples.findIndex(loud) - margin),
    samples.findLastIndex(loud) + margin
  )
}

/** Sentences and pauses (in seconds) as one recording. */
function record(path: string, voice: string, parts: ReadonlyArray<string | number>): void {
  const model = join(BACKEND_DIR, 'models/piper', `${voice}.onnx`)
  const { audio } = JSON.parse(readFileSync(`${model}.json`, 'utf8')) as {
    audio: { sample_rate: number }
  }
  const pieces = parts.map((part) => {
    if (typeof part === 'number') return new Float32Array(Math.round(part * audio.sample_rate))
    const raw = execFileSync(PIPER, ['--model', model, '--output_raw'], {
      input: part,
      maxBuffer: 1e8,
      stdio: ['pipe', 'pipe', 'ignore']
    })
    return trimmed(
      Float32Array.from({ length: raw.length >> 1 }, (_, i) => raw.readInt16LE(i * 2) / 32768),
      audio.sample_rate
    )
  })
  const samples = new Float32Array(pieces.reduce((sum, piece) => sum + piece.length, 0))
  pieces.reduce((at, piece) => {
    samples.set(piece, at)
    return at + piece.length
  }, 0)
  writeFileSync(path, Buffer.from(encodeWav(samples, audio.sample_rate)))
}

describe('wake phrase (GUI)', { skip: hasDisplay ? false : 'no display', timeout: 600_000 }, () => {
  let backend: E2EBackend
  let app: ElectronApp | undefined
  const work = mkdtempSync(join(tmpdir(), 'vca-wake-e2e-'))

  before(async () => {
    await promisify(execFile)('npx', ['electron-vite', 'build'], {
      cwd: APP_DIR,
      timeout: 240_000
    })
    backend = await startE2EBackend({
      ...(PIPER ? { TTS_PROVIDER: 'piper', PIPER_BINARY_PATH: PIPER } : {}),
      ...(WHISPER_URL ? { STT_PROVIDER: 'whisper', WHISPER_STT_URL: WHISPER_URL } : {})
    })
  })

  afterEach(async (context) => {
    const { passed } = context as unknown as { passed?: boolean }
    if (passed === false && app) console.error(`renderer logs:\n${app.logs.slice(-60).join('\n')}`)
    await app?.close()
    app = undefined
    setLang('vi')
  })

  after(async () => {
    await backend?.stop()
    rmSync(work, { recursive: true, force: true })
  })

  for (const lang of ['vi', 'en', 'zh'] as const)
    it(
      `${lang}: waits for the phrase, runs the command said with it, then waits again`,
      {
        skip: skip(lang)
      },
      async () => {
        const said = CONVERSATIONS[lang]
        const phrase = DEFAULT_WAKE_PHRASES[lang]
        const wav = join(work, `${lang}.wav`)
        const [half, rest] = said.command
        record(wav, said.voice, [
          6,
          said.before,
          4,
          `${phrase}, ${half}`,
          BREATH,
          rest,
          20,
          said.yes,
          60
        ])

        const email = `wake-${randomUUID().slice(0, 8)}@example.com`
        const { accessToken } = await backend.devLogin(email)
        const saved = await fetch(`${backend.apiUrl}/me/settings`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ language: lang })
        })
        assert.equal(saved.status, 200)
        const earlier = backend.count('POST', '/api/v1/voice/transcribe')

        const running = (app = await launchApp({
          appDir: APP_DIR,
          configHome: join(work, `config-${lang}`),
          env: { VOICE_BACKEND_URL: backend.url, VOICE_BACKEND_DEV_EMAIL: email },
          fakeMicWav: wav
        }))
        const status = `document.querySelector('.vad-main-text').innerText`
        const bubbles = (who: string): Promise<string[]> =>
          running.evaluate(
            `[...document.querySelectorAll('.chat-message.${who} .message-bubble')].map((m) => m.innerText)`
          )

        const signIn = text().header.signInDev
        await app.waitFor(`document.body.innerText.includes('${signIn}')`, 'dev sign-in button')
        await app.clickButton(signIn)
        setLang(lang)
        const t = text()
        await app.waitFor(
          `document.body.innerText.includes('${t.header.localCalendar}')`,
          'signed in, in the language of the account'
        )
        await app.waitFor(
          `document.querySelector('.chat-message.assistant').innerText.includes(${JSON.stringify(t.app.signedInLocal)})`,
          'greeted in that language'
        )
        const asleep = t.voice.asleep(phrase)[0]
        await app.evaluate(`document.querySelector('.wake-setting input').click()`)
        await app.waitFor(`${status} === '${asleep}'`, 'waiting for the phrase')

        await app.waitFor(
          `document.querySelectorAll('.chat-message.user').length > 0`,
          'command in the chat',
          60_000
        )
        const [command = ''] = await bubbles('user')
        console.log(`${lang} heard:`, command)
        assert.ok(
          command.toLowerCase().includes(said.title),
          `the first message is the whole command, not "${command}"`
        )
        assert.ok(!command.toLowerCase().includes(phrase.toLowerCase()))
        await app.waitFor(`document.querySelectorAll('.pending-btn').length === 2`, 'asks first')

        await app.waitFor(
          `document.querySelectorAll('.chat-message.user').length > 1 && !document.querySelector('.pending-btn')`,
          'created after the spoken yes',
          60_000
        )
        await app.waitFor(`${status} === '${asleep}'`, 'waiting again after 30 s', 75_000)
        await app.clickButton(t.voice.replay)
        await app.waitFor(
          `${status} === '${t.voice.states['speaking-assistant'][0]}'`,
          'the answer again'
        )
        await app.waitFor(`${status} === '${asleep}'`, 'still waiting for the phrase after that')
        console.log(`${lang} said:`, await bubbles('user'))
        console.log(`${lang} answered:`, await bubbles('assistant'))
        assert.equal((await bubbles('user')).length, 2)
        console.log(
          `${lang} server STT calls:`,
          backend.count('POST', '/api/v1/voice/transcribe') - earlier
        )
        const events = await fetch(
          `${backend.apiUrl}/calendar/events?${new URLSearchParams({
            timeMin: new Date().toISOString(),
            timeMax: new Date(Date.now() + 3 * 86_400_000).toISOString()
          })}`,
          { headers: { authorization: `Bearer ${accessToken}` } }
        )
        const body = await events.text()
        assert.equal(events.status, 200, body)
        assert.ok(body.toLowerCase().includes(said.title), `the event is in the calendar: ${body}`)
      }
    )
})
