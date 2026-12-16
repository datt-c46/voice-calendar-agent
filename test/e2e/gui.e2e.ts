/**
 * End-to-end through the real Electron UI: renderer → preload → IPC → main → real voice-backend.
 * The microphone is Chromium's fake capture device playing a real speech recording, so the whole voice pipeline
 * (VAD → WAV → /voice/transcribe → Gemini fake → agent → TTS) runs. Needs a display (skipped otherwise).
 * Run: pnpm test:e2e
 */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, afterEach, before, describe, it } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { vi } from '../../src/shared/i18n/vi'
import { startE2EBackend, type E2EBackend } from './backendHarness'
import { answeredSince, clipWithPause, launchApp, type ElectronApp } from './electronApp'

const APP_DIR = resolve(__dirname, '../..')
const SPEECH_WAV = process.env['E2E_SPEECH_WAV'] ?? '/usr/share/sounds/alsa/Front_Center.wav'
/** How much is seen of each dot of the microphone button, in px. */
const DOTS = `() => [...document.querySelectorAll('.mic-btn .voice-dots i')].map((dot) =>
  dot.offsetHeight - 2 * parseFloat(getComputedStyle(dot).clipPath.slice('inset('.length)))`
const hasDisplay =
  process.platform !== 'linux' || !!process.env['DISPLAY'] || !!process.env['WAYLAND_DISPLAY']

describe(
  'Electron app end-to-end (GUI)',
  { skip: hasDisplay ? false : 'no display', timeout: 300_000 },
  () => {
    let backend: E2EBackend
    let app: ElectronApp
    const work = mkdtempSync(join(tmpdir(), 'vca-gui-e2e-'))
    const configHome = join(work, 'config')
    const email = `gui-${randomUUID().slice(0, 8)}@example.com`
    const sessionFile = join(configHome, 'voice-calendar-agent', 'backend-session.bin')
    let failures = 0

    const launch = (): Promise<ElectronApp> =>
      launchApp({
        appDir: APP_DIR,
        configHome,
        env: { VOICE_BACKEND_URL: backend.url, VOICE_BACKEND_DEV_EMAIL: email },
        ...(existsSync(SPEECH_WAV) ? { fakeMicWav: clipWithPause(SPEECH_WAV, work) } : {})
      })

    /** Waits until a new assistant answer (not the "processing" placeholder) is shown, and returns it. */
    const waitAnswer = async (
      before: number,
      label: string
    ): Promise<{ text: string; intent: string }> => {
      await app.waitFor(answeredSince(before), label, 30_000)
      return app.lastAssistant()
    }

    /** Types a command and returns the assistant answer it produced. */
    const ask = async (text: string): Promise<{ text: string; intent: string }> => {
      const before = await app.assistantCount()
      await app.typeCommand(text)
      return waitAnswer(before, `answer to "${text}"`)
    }

    /** Clicks a confirm/cancel button and returns the answer. */
    const click = async (label: string): Promise<{ text: string; intent: string }> => {
      const before = await app.assistantCount()
      await app.clickButton(label)
      return waitAnswer(before, `answer to "${label}"`)
    }

    /** The microphone button: its size, the pictures in it, and how much is seen of each dot, in px. */
    const micButton = (): Promise<{ size: number[]; microphones: number; dots: number[] }> =>
      app.evaluate(`(() => {
        const button = document.querySelector('.mic-btn')
        const { width, height } = button.getBoundingClientRect()
        return {
          size: [width, height],
          microphones: button.querySelectorAll('svg').length,
          dots: (${DOTS})()
        }
      })()`)

    const pendingButtons = (): Promise<number> =>
      app.evaluate<number>(`document.querySelectorAll('.pending-btn').length`)

    before(async () => {
      await promisify(execFile)('npx', ['electron-vite', 'build'], {
        cwd: APP_DIR,
        timeout: 240_000
      })
      backend = await startE2EBackend()
      await backend.saveGeminiKey(email)
      app = await launch()
    })

    afterEach(async (t) => {
      // node:test passes the finished test context; keep a screenshot of the first failures for debugging.
      const ctx = t as unknown as { passed?: boolean; name: string }
      if (ctx.passed === false && failures++ < 3) {
        const file = join(work, `failure-${failures}.png`)
        await app?.screenshot(file).catch(() => undefined)
        console.error(`screenshot: ${file}\nrenderer logs:\n${app?.logs.slice(-20).join('\n')}`)
      }
    })

    after(async () => {
      await app?.close()
      await backend?.stop()
      if (failures === 0) rmSync(work, { recursive: true, force: true })
    })

    it('starts signed out with commands and microphone disabled', async () => {
      await app.waitFor(
        `document.body.innerText.includes('Đăng nhập bằng Google')`,
        'sign-in button'
      )
      assert.equal(await app.evaluate(`document.querySelector('.command-input').disabled`), true)
      assert.equal(await app.evaluate(`document.querySelector('.mic-btn-start').disabled`), true)
      assert.equal(
        await app.evaluate("document.querySelector('.brand').title"),
        `Máy chủ: ${backend.url}`
      )
    })

    it('signs in with the dev login', async () => {
      await app.clickButton('Đăng nhập thử')
      await app.waitFor(
        `document.body.innerText.includes(${JSON.stringify(email)}) && document.body.innerText.includes('Lịch nội bộ')`,
        'signed-in header'
      )
      assert.equal(await app.evaluate(`document.querySelector('.command-input').disabled`), false)
      assert.equal(await app.evaluate(`document.querySelector('.mic-btn-start').disabled`), false)
      assert.match((await app.lastAssistant()).text, /Đã đăng nhập/)
      assert.match(await app.text(), /Asia\/Bangkok/)
    })

    it('creates an event from a typed command and reads the answer with the server voice', async () => {
      const ttsBefore = backend.count('POST', '/api/v1/tts/synthesize')
      const answer = await ask('Tạo lịch họp nhóm ngày mai lúc 9 giờ')
      assert.equal(answer.intent, 'CREATE_EVENT')
      assert.match(answer.text, /Đã tạo lịch "Họp nhóm"/)
      assert.match(answer.text, /09:00 – \d{2}:\d{2}\s+\S.*, \d{2}\/\d{2}\/\d{4}/) // event card in the user's zone
      const deadline = Date.now() + 10_000
      while (
        backend.count('POST', '/api/v1/tts/synthesize') === ttsBefore &&
        Date.now() < deadline
      ) {
        await new Promise((r) => setTimeout(r, 200))
      }
      assert.ok(
        backend.count('POST', '/api/v1/tts/synthesize') > ttsBefore,
        'TTS went through voice-backend'
      )
    })

    it('deletes after clicking "Xác nhận"', async () => {
      const question = await ask('Xóa họp nhóm ngày mai')
      assert.equal(question.intent, 'DELETE_EVENT')
      assert.equal(await pendingButtons(), 2)
      const done = await click('Xác nhận')
      assert.match(done.text, /Đã xóa lịch "Họp nhóm"/)
      assert.equal(await pendingButtons(), 0)
    })

    it('keeps the event after clicking "Hủy"', async () => {
      assert.equal((await ask('Tạo lịch ăn trưa ngày mai lúc 12 giờ')).intent, 'CREATE_EVENT')
      await ask('Xóa lịch ăn trưa ngày mai')
      assert.equal((await click('Hủy')).intent, 'REJECT_ACTION')
      assert.equal(await pendingButtons(), 0)
      assert.match((await ask('Ngày mai tôi có lịch gì?')).text, /Ăn trưa/)
    })

    it('answering "có" in the same conversation applies the change and settles the buttons', async () => {
      const question = await ask('Dời lịch ăn trưa ngày mai sang 13 giờ')
      assert.equal(question.intent, 'UPDATE_EVENT', question.text)
      assert.equal(await pendingButtons(), 2)
      const yes = await ask('có')
      assert.equal(yes.intent, 'CONFIRM_ACTION', yes.text)
      assert.equal(await pendingButtons(), 0)
      assert.match((await ask('Ngày mai tôi có lịch gì?')).text, /13:00/)
    })

    it('asks when a new event should start, and creates it at the start clicked', async () => {
      const question = await ask('Tạo lịch gọi Alice')
      assert.equal(question.intent, 'CREATE_EVENT')
      assert.match(question.text, /Bạn muốn đặt lịch "Gọi Alice" vào lúc nào\?/)
      const starts = await app.evaluate<string[]>(
        `[...document.querySelectorAll('.choice-btn .choice-label')].map((x) => x.innerText)`
      )
      assert.ok(starts.length >= 1 && starts.length <= 4, starts.join(' | '))
      // The numbered lines of the reply are the buttons, not text.
      assert.doesNotMatch(question.text, /^1\. /m)
      const last = starts.at(-1) ?? ''
      const done = await click(last)
      assert.equal(done.intent, 'CREATE_EVENT', done.text)
      assert.match(done.text, /Đã tạo lịch "Gọi Alice"/)
      assert.match(done.text, new RegExp(last.slice(-5)))
      assert.equal(await app.evaluate<number>(`document.querySelectorAll('.choice-btn').length`), 0)
    })

    it('takes another time from the date and time picker, or cancels', async () => {
      await ask('Tạo lịch gọi Bob')
      const day = new Date(Date.now() + 3 * 86_400_000)
      const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
      await app.evaluate(`(() => {
        const input = document.querySelector('.choice-time-input')
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '${date}T15:30')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })()`)
      const done = await click('Chọn giờ này')
      assert.equal(done.intent, 'CREATE_EVENT', done.text)
      assert.match(done.text, /Đã tạo lịch "Gọi Bob" \(15:30 - 16:00/)

      await ask('Tạo lịch gọi Carol')
      const cancelled = await click('Hủy')
      assert.equal(cancelled.intent, 'REJECT_ACTION', cancelled.text)
      assert.match(cancelled.text, /lịch "Gọi Carol" chưa được tạo/)
    })

    it(
      'runs a spoken command end to end (mic → VAD → STT → agent → TTS)',
      { skip: !existsSync(SPEECH_WAV) },
      async () => {
        // What is said while the last answer is still being read aloud counts as its echo.
        const reading = (): string => app.logs.filter((l) => l.includes('[TTS Queue]')).at(-1) ?? ''
        for (let i = 0; i < 100 && !reading().includes('Completed all'); i++) await delay(100)
        const transcript = 'Ngày mai tôi có lịch gì'
        backend.gemini.transcripts.push(transcript)
        const sttBefore = backend.count('POST', '/api/v1/voice/transcribe')
        const userMessages = `[...document.querySelectorAll('.chat-message.user')].filter((m) => m.innerText.includes(${JSON.stringify(transcript)})).length`
        const typedBefore = await app.evaluate<number>(userMessages)
        const answersBefore = await app.assistantCount()
        assert.deepEqual(await micButton(), { size: [42, 42], microphones: 1, dots: [] })
        await app.evaluate(`(() => {
          window.dotFrames = []
          const look = () => {
            const dots = (${DOTS})()
            if (dots.length) window.dotFrames.push({ dots, state: document.querySelector('.vad-main-text').innerText })
            if (window.dotFrames) requestAnimationFrame(look)
          }
          look()
        })()`)
        await app.clickButton('Bắt đầu nghe')
        await app.waitFor(`${userMessages} > ${typedBefore}`, 'spoken command in the chat', 45_000)
        await waitAnswer(answersBefore, 'answer to the spoken command')
        await app.waitFor(`!!document.querySelector('.mic-btn-stop')`, 'Dừng nghe button')
        const listening = await micButton()
        assert.deepEqual([listening.size, listening.microphones], [[42, 42], 0])
        assert.equal(listening.dots.length, 4)
        const frames = await app.evaluate<Array<{ dots: number[]; state: string }>>(
          `(() => { const frames = window.dotFrames; window.dotFrames = null; return frames })()`
        )
        await app.clickButton('Dừng nghe')
        assert.deepEqual(await micButton(), { size: [42, 42], microphones: 1, dots: [] })

        assert.ok(
          frames.some(({ dots }) => dots.every((seen) => seen === 5)),
          'nobody talks: four dots'
        )
        const highest = frames
          .filter(({ state }) => state === vi.voice.states.speaking[0])
          .map(({ dots }) => dots)
          .reduce((a, b) => (Math.max(...a) >= Math.max(...b) ? a : b))
        assert.ok(Math.max(...highest) > 12, `a voice stretches them: ${highest}`)
        assert.ok(Math.max(...highest) - Math.min(...highest) > 3, `like a wave: ${highest}`)

        const answer = await app.lastAssistant()
        assert.equal(answer.intent, 'LIST_EVENTS', answer.text)
        assert.match(answer.text, /Ăn trưa/)
        assert.ok(backend.count('POST', '/api/v1/voice/transcribe') > sttBefore)
        const audio = backend.gemini.calls.find((c) => c.hasAudio && c.audioBytes > 8_000)
        assert.ok(audio, 'the recorded WAV reached the STT provider')
        assert.equal(audio.audioMimeType, 'audio/wav')
        assert.match(await app.text(), new RegExp(transcript)) // transcription panel
      }
    )

    it('stays at the newest message while the window changes its shape', async () => {
      const left = `(({ scrollHeight, scrollTop, clientHeight }) => scrollHeight - scrollTop - clientHeight)(document.querySelector('.chat-feed'))`
      await app.waitFor(`${left} <= 1`, 'the newest message')
      for (const [width, height] of [
        [1280, 820],
        [960, 720],
        [720, 900],
        [360, 640],
        [960, 720]
      ]) {
        await app.cdp('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: false
        })
        await app.waitFor(`innerWidth === ${width} && ${left} <= 1`, `the end at ${width} px`)
      }
      await app.cdp('Emulation.clearDeviceMetricsOverride')
    })

    it('stays signed in when the server rotates its signing key', async () => {
      await backend.restart({ JWT_SECRET: randomUUID() + randomUUID() })
      assert.equal((await ask('Ngày mai tôi có lịch gì?')).intent, 'LIST_EVENTS')
      assert.match(await app.text(), new RegExp(email))
    })

    it('shows a clear error while the server is down, then recovers', async () => {
      await backend.pause()
      const down = await ask('Ngày mai tôi có lịch gì?')
      assert.match(down.text, /Không kết nối được tới máy chủ/)
      await backend.restart()
      assert.equal((await ask('Ngày mai tôi có lịch gì?')).intent, 'LIST_EVENTS')
    })

    it('keeps the session across an app restart (OS-encrypted session file)', async (t) => {
      if (!existsSync(sessionFile)) {
        t.skip('safeStorage cannot encrypt on this machine: the session is kept in memory only')
        return
      }
      await app.close()
      app = await launch()
      await app.waitFor(
        `document.body.innerText.includes(${JSON.stringify(email)})`,
        'restored session',
        30_000
      )
      assert.equal((await ask('Ngày mai tôi có lịch gì?')).intent, 'LIST_EVENTS')
    })

    it('returns to the sign-in screen when the account is deleted on another device', async () => {
      const other = await backend.devLogin(email)
      const res = await fetch(`${backend.apiUrl}/me`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${other.accessToken}` }
      })
      assert.equal(res.status, 204)
      await app.typeCommand('Ngày mai tôi có lịch gì?')
      await app.waitFor(
        `document.body.innerText.includes('Đăng nhập bằng Google')`,
        'signed-out header (pushed)'
      )
      assert.equal(await app.evaluate(`document.querySelector('.command-input').disabled`), true)
      assert.equal(existsSync(sessionFile), false)
    })

    it('signs in again and signs out', async () => {
      await app.clickButton('Đăng nhập thử')
      await app.waitFor(`document.body.innerText.includes('Đăng xuất')`, 'signed in')
      await app.clickButton('Đăng xuất')
      await app.waitFor(`document.body.innerText.includes('Đăng nhập bằng Google')`, 'signed out')
      assert.match((await app.lastAssistant()).text, /Đã đăng xuất/)
      assert.equal(existsSync(sessionFile), false)
      assert.equal(
        readdirSync(join(configHome, 'voice-calendar-agent')).includes('auth_tokens.bin'),
        false
      )
    })
  }
)
