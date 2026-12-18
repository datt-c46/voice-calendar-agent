/**
 * Every setting, through the real app and a real voice-backend: each one has to do what it says, not only move.
 * Needs a display (skipped otherwise). Run: pnpm test:e2e
 */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, afterEach, before, describe, it } from 'node:test'
import { promisify } from 'node:util'
import { SOUND_NAMES, type SoundName } from '../../src/renderer/src/sounds/effects'
import { encodeWav } from '../../src/renderer/src/utils/audioEncoder'
import type { LlmKeysStatus, UserSettings } from '../../src/shared/backend'
import type { Messages } from '../../src/shared/i18n'
import { en } from '../../src/shared/i18n/en'
import { vi } from '../../src/shared/i18n/vi'
import { PROVIDERS, type LlmProvider } from '../../src/shared/llmProviders'
import { DEFAULT_WAKE_PHRASES } from '../../src/shared/wakePhrase'
import { startFakeOllama, type FakeOllama } from '../helpers/fakeOllama'
import { LOCAL_MODELS } from '../../src/shared/localModels'
import { SOUND_PRINTS, soundPrint } from '../helpers/soundPrint'
import { startE2EBackend, type E2EBackend } from './backendHarness'
import { launchApp, type ElectronApp } from './electronApp'
import { REFUSED_GEMINI_KEY } from './fakeGemini'
import {
  button,
  choose,
  click,
  element,
  field,
  fill,
  hasText,
  pressKey,
  settled,
  viewport
} from './page'

const APP_DIR = resolve(__dirname, '../..')
const wakeModel = existsSync(join(APP_DIR, 'resources/stt-vi/encoder.int8.onnx'))
const hasDisplay =
  process.platform !== 'linux' || !!process.env['DISPLAY'] || !!process.env['WAYLAND_DISPLAY']

type Tab = keyof Messages['settings']['tabs']
const { version } = JSON.parse(readFileSync(join(APP_DIR, 'package.json'), 'utf8')) as {
  version: string
}
const t = vi.settings
const WINDOW = 'electron.BrowserWindow.getAllWindows()[0]'

/**
 * Notes what the app does with the microphone and the speakers, as `window.sound`. `played` has a `name` for the sounds
 * of the app, the voice has none, and a `speed` when the app itself speeds the voice up.
 */
const LISTEN_IN = `(() => {
  const sound = (window.sound = { tracks: [], played: [] })
  const prints = ${JSON.stringify(SOUND_PRINTS)}
  const printOf = ${soundPrint.toString()}
  const media = navigator.mediaDevices
  const open = media.getUserMedia.bind(media)
  media.getUserMedia = async (constraints) => {
    const stream = await open(constraints)
    sound.tracks.push(...stream.getAudioTracks())
    return stream
  }
  const play = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    sound.played.push({
      name: prints[printOf(this.buffer.getChannelData(0))],
      seconds: this.buffer.duration,
      speaker: this.context.sinkId,
      volume: volumes.get(this)?.gain?.value
    })
    return play.apply(this, args)
  }
  const playElement = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = async function () {
    await playElement.call(this)
    sound.played.push({
      seconds: this.duration,
      speed: this.playbackRate,
      speaker: this.sinkId,
      volume: this.volume
    })
  }
  const volumes = new WeakMap()
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (to, ...rest) {
    volumes.set(this, to)
    return connect.call(this, to, ...rest)
  }
})()`

describe('settings (GUI)', { skip: hasDisplay ? false : 'no display', timeout: 300_000 }, () => {
  let backend: E2EBackend
  let ollama: FakeOllama
  let app: ElectronApp
  let failures = 0
  const logs: string[] = []
  const work = mkdtempSync(join(tmpdir(), 'vca-settings-e2e-'))
  const microphone = join(work, 'microphone.wav')
  const email = `settings-${randomUUID().slice(0, 8)}@example.com`

  /** What the microphone hears from the next time it is opened. */
  const hears = (loudness: number): void =>
    writeFileSync(
      microphone,
      Buffer.from(encodeWav(new Float32Array(32_000).map(() => (Math.random() * 2 - 1) * loudness)))
    )

  const launch = async (): Promise<void> => {
    app = await launchApp({
      appDir: APP_DIR,
      configHome: join(work, 'config'),
      env: {
        VOICE_BACKEND_URL: backend.url,
        VOICE_BACKEND_DEV_EMAIL: email,
        VOICE_CALENDAR_OLLAMA_URL: ollama.url
      },
      fakeMicWav: microphone
    })
    await app.waitFor(element('.command-input'), 'the app')
    await app.evaluate(LISTEN_IN)
  }
  const signIn = async (): Promise<void> => {
    await click(app, button(vi.header.signInDev), 'dev sign-in')
    await app.waitFor(`${hasText(email)} && ${hasText(vi.app.signedInLocal)}`, 'signed in')
  }

  /** How often a command asked the model on this computer: it also names conversations, when it has time. */
  const questions = (): number =>
    ollama.chats.filter(({ prompt }) => !String(prompt).startsWith('Conversation ')).length

  /** The user's data as the server has it, seen from another device; that one signs in again only when it has to. */
  let otherDevice: string | null = null
  const server = async <T>(path: string): Promise<T> => {
    const signedIn = otherDevice !== null
    otherDevice ??= (await backend.devLogin(email)).accessToken
    const res = await fetch(`${backend.apiUrl}${path}`, {
      headers: { authorization: `Bearer ${otherDevice}` }
    })
    if (res.status === 401 && signedIn) {
      otherDevice = null
      return server<T>(path)
    }
    assert.equal(res.status, 200, path)
    return (await res.json()) as T
  }
  const saved = async (expected: Partial<UserSettings>): Promise<void> => {
    const deadline = Date.now() + 10_000
    for (;;) {
      const { settings } = await server<{ settings: UserSettings }>('/me')
      const wrong = Object.entries(expected).filter(
        ([key, value]) => settings[key as keyof UserSettings] !== value
      )
      if (wrong.length === 0) break
      if (Date.now() > deadline) assert.fail(`not saved: ${JSON.stringify(wrong)}`)
      await new Promise((r) => setTimeout(r, 100))
    }
  }

  const dialogOpen = element('dialog[open] .settings')
  const open = async (tab: Tab, messages: Messages = vi): Promise<void> => {
    if (!(await app.evaluate(`!!${dialogOpen}`)))
      await click(app, button(messages.header.settings, '.app-header'), 'settings')
    const name = messages.settings.tabs[tab]
    await click(app, button(name, '.settings-tabs'), name)
    await app.waitFor(
      `[...document.querySelectorAll('.settings-panel')].find(p => p.getClientRects().length)
          ?.querySelector('h3').innerText === ${JSON.stringify(name)}`,
      `the tab ${name}`
    )
  }
  const close = async (messages: Messages = vi): Promise<void> => {
    await click(app, button(messages.app.close, 'dialog'), 'close')
    await app.waitFor(`!${dialogOpen}`, 'settings closed')
  }
  const press = (name: string, scope = '.settings-panels'): Promise<void> =>
    click(app, button(name, scope), name)
  /** Answers the question of a row that asks first. */
  const confirm = (name: string): Promise<void> => press(name, '.settings-confirm')
  const inMain = <T>(expression: string): Promise<T> => app.inMain<T>(expression)
  const status = `${element('.vad-status')}.innerText`
  /** The sounds of the app since the last look, without those of the clicks that lead from one check to the next. */
  const soundsPlayed = (...names: SoundName[]): string =>
    `window.sound.played.map(one => one.name).filter(name => name && !['tap', 'on', 'off'].includes(name)).join() === ${JSON.stringify(names.join())}`
  /** Waits for what is still playing, as a click is not heard over another sound; the longest takes 0.6 s. */
  const forgetSounds = async (): Promise<void> => {
    await app.evaluate('new Promise(done => setTimeout(done, 700))')
    await app.evaluate('void (window.sound.played.length = 0)')
  }

  const ask = async (text: string): Promise<{ text: string; intent: string }> => {
    const answers = `document.querySelectorAll('.chat-message.assistant .intent-tag').length`
    const before = await app.evaluate<number>(answers)
    await app.typeCommand(text)
    await app.waitFor(`${answers} > ${before}`, `answer to "${text}"`)
    return app.lastAssistant()
  }

  before(async () => {
    await promisify(execFile)('npx', ['electron-vite', 'build'], {
      cwd: APP_DIR,
      timeout: 240_000
    })
    // The tests click, and look at what the server has, far faster than a person does.
    backend = await startE2EBackend({ INTENT_EXTRACTOR: 'hybrid', RATE_LIMIT_MAX: '1000' })
    ollama = await startFakeOllama()
    hears(0.5)
    await launch()
    await signIn()
  })

  afterEach(async (context) => {
    const { passed } = context as unknown as { passed?: boolean }
    if (passed === false && failures++ < 3) {
      const file = join(work, `failure-${failures}.png`)
      await app?.screenshot(file).catch(() => undefined)
      console.error(`screenshot: ${file}\nrenderer logs:\n${app?.logs.slice(-20).join('\n')}`)
    }
  })

  after(async () => {
    await app?.close()
    await backend?.stop()
    await ollama?.close()
    if (failures === 0) rmSync(work, { recursive: true, force: true })
  })

  it('has nine tabs that the keyboard can walk through', async () => {
    await click(app, button(vi.header.settings, '.app-header'), 'settings')
    const focused = `document.activeElement.matches('.settings-tab[aria-selected=true]') && document.activeElement.innerText.trim()`
    const names = Object.values(t.tabs)
    for (const name of [...names, names[0]]) {
      await app.waitFor(`(${focused}) === ${JSON.stringify(name)}`, `${name} has the focus`)
      assert.equal(
        await app.evaluate(`${element('.settings-panel:not([style*=none]) h3')}.innerText`),
        name
      )
      await pressKey(app, 'ArrowDown')
    }
    await pressKey(app, 'End')
    await app.waitFor(`(${focused}) === ${JSON.stringify(t.tabs.about)}`, 'the last tab')
    await pressKey(app, 'Home')
    await app.waitFor(`(${focused}) === ${JSON.stringify(t.tabs.general)}`, 'the first tab')
    await pressKey(app, 'Escape')
    await app.waitFor(`!${dialogOpen}`, 'Escape closes the settings')
  })

  it('appearance: light or dark, and the text size', async () => {
    await open('appearance')
    const theme = 'document.documentElement.dataset.theme'
    await click(app, field(t.appearance.themes.dark), 'dark')
    await app.waitFor(`${theme} === 'dark'`, 'dark theme')
    await click(app, field(t.appearance.themes.light), 'light')
    await app.waitFor(`${theme} === 'light'`, 'light theme')
    await click(app, field(t.appearance.themes.system), 'theme of the system')
    await app.waitFor(
      `${theme} === (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')`,
      'theme of the system'
    )

    const zoom = (): Promise<number> => inMain<number>(`${WINDOW}.webContents.getZoomFactor()`)
    await click(app, field(t.appearance.textSizes[130]), 'very large text')
    await app.waitFor('devicePixelRatio > 1.29', 'larger page')
    assert.ok(Math.abs((await zoom()) - 1.3) < 0.001)
    assert.deepEqual(await inMain(`${WINDOW}.getMinimumSize()`), [468, 728])
    await click(app, field(t.appearance.textSizes[100]), 'normal text')
    await app.waitFor('devicePixelRatio < 1.01', 'normal page')
    assert.equal(await zoom(), 1)
  })

  it('moves: the dialog, its tabs and the knob of a switch', async () => {
    await open('general')
    const animation = (selector: string): Promise<string> =>
      app.evaluate<string>(`getComputedStyle(${element(selector)}).animationName`)
    assert.equal(await animation('dialog[open]'), 'unfold')
    assert.equal(await animation('.settings-panel:not([style*=none]) > *'), 'rise')
    // Where the knob is, picture by picture: it slides from 12 to 30 px and back.
    for (const end of [30, 12]) {
      const places = await app.evaluate<number[]>(`(async () => {
        const knob = ${field(t.general.alwaysOnTop)}
        knob.click()
        const places = []
        for (const until = performance.now() + 500; performance.now() < until; ) {
          await new Promise(requestAnimationFrame)
          places.push(parseFloat(getComputedStyle(knob).getPropertyValue('--knob')))
        }
        return places
      })()`)
      assert.ok(
        places.some((x) => x > 14 && x < 28),
        `on the way: ${places}`
      )
      assert.equal(places.at(-1), end)
    }
  })

  it('general: staying on top', async () => {
    await open('general')
    const onTop = (): Promise<boolean> => inMain<boolean>(`${WINDOW}.isAlwaysOnTop()`)
    for (const expected of [true, false]) {
      await click(app, field(t.general.alwaysOnTop), 'stay on top')
      await app.waitFor(`${field(t.general.alwaysOnTop)}.checked === ${expected}`, 'switch')
      assert.equal(await onTop(), expected)
    }
  })

  it('general: the language of the app, the answers and the voice', async () => {
    await open('speech')
    await choose(app, field(t.speech.voice), 'mock-vi')
    await saved({ ttsVoiceId: 'mock-vi' })
    await open('general')
    await choose(app, field(t.general.language), 'en')
    await app.waitFor(`document.documentElement.lang === 'en'`, 'English')
    await saved({ language: 'en', ttsVoiceId: null }) // that voice speaks no English
    await open('speech', en)
    assert.deepEqual(
      await app.evaluate(`[...${field(en.settings.speech.voice)}.options].map(o => o.value)`),
      ['', 'mock-en']
    )
    await close(en)
    assert.match((await ask('What do I have tomorrow?')).text, /^[\x20-\x7e’“”]+$/)
    await open('general', en)
    await choose(app, field(en.settings.general.language), 'vi')
    await app.waitFor(`document.documentElement.lang === 'vi'`, 'Vietnamese')
    await saved({ language: 'vi' })
  })

  it('speech: when answers are read aloud', async () => {
    const spoken = (): number => backend.count('POST', '/api/v1/tts/synthesize')
    for (const [mode, speaks] of [
      ['never', false],
      ['voice', false],
      ['always', true]
    ] as const) {
      await open('speech')
      await choose(app, field(t.speech.speak), mode)
      await close()
      const before = spoken()
      await ask('Ngày mai tôi có lịch gì?')
      await new Promise((r) => setTimeout(r, 1_000))
      assert.equal(spoken() > before, speaks, mode)
    }
  })

  it('speech: voice, speed, volume and speaker, heard in the preview', async () => {
    await open('speech')
    const preview = async (): Promise<{ seconds: number; speaker: string; volume: number }> => {
      const voice = 'window.sound.played.find(one => !one.name)'
      await forgetSounds()
      await press(t.speech.preview)
      await app.waitFor(voice, 'the preview')
      await app.waitFor(button(t.speech.stopPreview), 'a button to stop it')
      await press(t.speech.stopPreview)
      await app.waitFor(button(t.speech.preview), 'stopped')
      return app.evaluate(voice)
    }
    const normal = await preview()
    assert.equal(normal.volume, 1)
    assert.equal(normal.speaker, '')

    const slide = async (label: string, key: 'Home' | 'End' | 'ArrowLeft'): Promise<void> => {
      await app.evaluate(`${field(label)}.focus()`)
      await pressKey(app, key)
    }
    await slide(t.speech.rate, 'End')
    await slide(t.speech.volume, 'ArrowLeft')
    await slide(t.speech.volume, 'ArrowLeft')
    await app.waitFor(`${hasText('1,50×')} && ${hasText('90%')}`, 'the new values')
    const speaker = await app.evaluate<string>(`${field(t.speech.speaker)}.options[2].value`)
    await choose(app, field(t.speech.speaker), speaker)
    const changed = await preview()
    assert.ok(Math.abs(changed.seconds - normal.seconds / 1.5) < 0.05, 'half as fast again')
    assert.ok(Math.abs(changed.volume - 0.9) < 0.001)
    assert.equal(changed.speaker, speaker)

    await press(t.speech.preview)
    await app.waitFor(button(t.speech.stopPreview), 'a third preview')
    await open('general')
    await open('speech')
    await app.waitFor(button(t.speech.preview), 'leaving the tab ended it')
  })

  it('speech: a sound for each thing, how loud, which ones, and each to listen to', async () => {
    const { sounds } = t.speech
    const last = 'window.sound.played.at(-1)'
    const listen = async (name: SoundName): Promise<void> => {
      await press(sounds.listen(sounds.names[name]))
      await app.waitFor(`${last}?.name === '${name}'`, `the sound ${name}`)
    }
    await open('speech')
    for (const name of SOUND_NAMES) await listen(name)
    assert.equal((await app.evaluate<{ volume: number }>(last)).volume.toFixed(2), '0.60')
    await app.evaluate(`${field(sounds.volume)}.focus()`)
    await pressKey(app, 'End')
    await listen('created')
    assert.equal((await app.evaluate<{ volume: number }>(last)).volume, 1)

    // What happens in the chat is heard, and so is what is pressed.
    await close()
    await forgetSounds()
    await app.clickButton(vi.header.settings)
    await app.waitFor(`${last}?.name === 'tap'`, 'a button')
    await close()
    await forgetSounds()
    await ask('Đặt lịch họp nhóm lúc 9 giờ sáng mai')
    await app.waitFor(soundsPlayed('sent', 'created'), 'a new event')
    await forgetSounds()
    await ask('Xóa lịch họp nhóm')
    await app.waitFor(soundsPlayed('sent', 'question'), 'a question')
    await forgetSounds()
    await app.clickButton(vi.chat.confirm)
    await app.waitFor(soundsPlayed('deleted'), 'the event is gone')

    // A group that is off is silent, but can still be listened to.
    await open('speech')
    await click(app, field(sounds.groups.answerSounds), 'no answers')
    await click(app, field(sounds.groups.touchSounds), 'no touches')
    await listen('created')
    await close()
    await forgetSounds()
    await ask('Ngày mai tôi có lịch gì?')
    await settled(app)
    assert.deepEqual(
      await app.evaluate('window.sound.played.filter(one => one.name).map(one => one.name)'),
      []
    )
    await open('speech')
    await click(app, field(sounds.groups.answerSounds), 'answers')
    await click(app, field(sounds.groups.touchSounds), 'touches')
    await app.waitFor(`${last}?.name === 'on'`, 'a switch')
    await close()
  })

  it('microphone: device, processing and level', async () => {
    await open('microphone')
    const meter = `parseFloat(${element('.settings-meter span')}?.style.width)`
    const track = 'window.sound.tracks.at(-1)'
    const label = t.microphone.test
    await press(label)
    await app.waitFor(`${meter} > 5`, 'the meter moves')
    const { deviceId, ...before } = await app.evaluate<MediaTrackSettings>(`${track}.getSettings()`)
    assert.equal(before.noiseSuppression, true)
    assert.equal(before.autoGainControl, true)

    // A running test goes on with each new setting.
    await click(app, field(t.microphone.noiseSuppression), 'noise suppression')
    await app.waitFor(`${track}.getSettings().noiseSuppression === false`, 'noise stays')
    await click(app, field(t.microphone.autoGain), 'automatic gain')
    await app.waitFor(`${track}.getSettings().autoGainControl === false`, 'loudness stays')
    const other = await app.evaluate<string>(
      `[...${field(t.microphone.device)}.options].find(o => o.value && o.value !== ${JSON.stringify(deviceId)}).value`
    )
    await choose(app, field(t.microphone.device), other)
    await app.waitFor(
      `${track}.getSettings().deviceId === ${JSON.stringify(other)}`,
      'the other microphone'
    )
    await app.waitFor(`${meter} > 5`, 'the other microphone hears too')

    const closed = `window.sound.tracks.every(one => one.readyState === 'ended')`
    await press(t.microphone.stopTest)
    await app.waitFor(closed, 'the microphone is off')
    await press(label)
    await app.waitFor(`${meter} > 5`, 'a second test')
    await open('general')
    await app.waitFor(closed, 'leaving the tab turns the microphone off')
    await open('microphone')
    await app.waitFor(button(label), 'the test is over')
  })

  it('microphone: wake phrase', { skip: !wakeModel && 'no on-device model' }, async () => {
    const phrase = field(t.microphone.wakePhrase)
    await fill(app, phrase, 'Trợ lý')
    await press(t.microphone.wakePhraseSave)
    await app.waitFor(hasText(t.microphone.wakePhraseProblems['too-short']), 'refused')
    await fill(app, phrase, 'Trợ lý ơi')
    await press(t.microphone.wakePhraseSave)
    await app.waitFor(button(t.microphone.wakePhraseReset), 'saved')
    await close()
    assert.ok(await app.evaluate(hasText(vi.wake.call('Trợ lý ơi'))))
    await open('microphone')
    await press(t.microphone.wakePhraseReset)
    await app.waitFor(`${phrase}.value === ${JSON.stringify(DEFAULT_WAKE_PHRASES.vi)}`, 'reset')
  })

  it(
    'microphone: waits for the call, and again after the chosen time',
    { skip: !wakeModel && 'no on-device model' },
    async () => {
      const [waiting] = vi.voice.asleep('')
      hears(0)
      for (const chimes of [true, false]) {
        await open('microphone')
        if (chimes) {
          await click(app, field(t.microphone.wake), 'wake')
          await choose(app, field(t.microphone.awake), '15')
        } else {
          await open('speech')
          await click(app, field(t.speech.sounds.groups.chimes), 'chimes')
        }
        await close()
        await app.waitFor(`${status}.includes(${JSON.stringify(waiting)})`, 'waiting')
        await forgetSounds()
        await app.clickButton(vi.mic.start)
        await app.waitFor(
          `${status}.includes(${JSON.stringify(vi.voice.awake(vi.duration(15))[1])})`,
          'listening for 15 seconds'
        )
        const startedAt = Date.now()
        await app.waitFor(`${status}.includes(${JSON.stringify(waiting)})`, 'waiting', 40_000)
        assert.ok(Date.now() - startedAt > 12_000, 'not before the time is over')
        const heard: SoundName[] = chimes ? ['listening', 'waiting'] : []
        await app.waitFor(soundsPlayed(...heard), 'the sounds of the microphone')
      }
      await open('speech')
      await click(app, field(t.speech.sounds.groups.chimes), 'chimes')
      await open('microphone')
      await click(app, field(t.microphone.wake), 'wake')
      await close()
      await app.waitFor(`${status}.includes(${JSON.stringify(vi.voice.states.idle[0])})`, 'off')
    }
  )

  it('microphone: the system-wide shortcut', async () => {
    const keys = 'CommandOrControl+Alt+L'
    const registered = (): Promise<boolean> =>
      inMain<boolean>(`electron.globalShortcut.isRegistered('${keys}')`)
    await open('microphone')
    await choose(app, field(t.microphone.shortcut), keys)
    await app.waitFor(`!${hasText(t.microphone.shortcutTaken)}`, 'no objection')
    assert.equal(await registered(), true)
    const [listening] = vi.voice.states.listening
    await inMain(`${WINDOW}.webContents.send('app:shortcut')`) // what its callback does
    await app.waitFor(
      `!${dialogOpen} && ${status}.includes(${JSON.stringify(listening)})`,
      'listening'
    )
    await inMain(`${WINDOW}.webContents.send('app:shortcut')`)
    await app.waitFor(`!${status}.includes(${JSON.stringify(listening)})`, 'stopped')
    await open('microphone')
    await choose(app, field(t.microphone.shortcut), '')
    await new Promise((r) => setTimeout(r, 300))
    assert.equal(await registered(), false)
  })

  it('AI: without a model, a guide shows how to get a free Gemini key and leads to its field', async () => {
    const g = t.ai.guide.cloud
    const guide = element('.settings-panels .model-guide')
    const choice = (kind: 'cloud' | 'local'): string =>
      element(`.settings-panels .model-guide input[value=${kind}]`)
    const provider = field(t.ai.provider)
    const key = field(t.ai.key(PROVIDERS.gemini.name))
    const lit = element('.key-form.is-lit')
    await inMain(`(() => {
        globalThis.opened = []
        electron.shell.openExternal = async (url) => { globalThis.opened.push(url) }
      })()`)
    await open('ai')
    await app.waitFor(
      `${guide}?.getClientRects().length && ${choice('cloud')}.checked`,
      'the guide, on Cloud'
    )
    assert.equal(await app.evaluate(`${guide}.previousElementSibling.tagName`), 'H3', 'on top')

    // Four steps, each with a picture that a screen reader can tell, pointing at what to click.
    const steps = await app.evaluate<{ picture: string | null; callout: boolean }[]>(
      `[...document.querySelectorAll('.settings-panels .model-guide-steps > li')].map((step) => {
        const picture = step.querySelector('svg[role=img]')
        return {
          picture: picture?.getAttribute('aria-label') ?? null,
          callout: !!picture?.textContent.includes(${JSON.stringify(g.callout)})
        }
      })`
    )
    assert.deepEqual(
      steps,
      (['open', 'signIn', 'create', 'copy'] as const).map((step) => ({
        picture: g.pictures[step],
        callout: true
      }))
    )

    // The first step opens the page of the keys in the browser.
    await click(
      app,
      `[...document.querySelectorAll('.settings-panels .model-guide a')].find(a => a.innerText.trim() === ${JSON.stringify(g.open)})`,
      g.open
    )
    let url: string | undefined
    for (const deadline = Date.now() + 10_000; !url; [url] = await inMain<string[]>('opened'))
      assert.ok(Date.now() < deadline, 'the browser opens')
    assert.equal(url, PROVIDERS.gemini.keyPage)

    // The arrow keys go from one choice to the other.
    await app.evaluate(`${choice('cloud')}.focus()`)
    await pressKey(app, 'ArrowDown')
    await app.waitFor(
      `${choice('local')}.checked && !${button(g.paste, '.settings-panels')}`,
      'Local'
    )
    await pressKey(app, 'ArrowUp')
    await app.waitFor(
      `${choice('cloud')}.checked && ${button(g.paste, '.settings-panels')}`,
      'Cloud again'
    )

    // The last button leads to the field of the Gemini key, from any provider: in view, lit up, the keyboard in it.
    await choose(app, provider, 'openai')
    await app.waitFor(field(t.ai.key(PROVIDERS.openai.name)), 'the field of OpenAI')
    await press(g.paste)
    await app.waitFor(
      `${provider}.value === 'gemini' && ${lit} && document.activeElement === ${key} &&
        ${hasText(g.pasteHint(t.ai.saveKey))}`,
      'the field of the Gemini key'
    )
    assert.ok(
      await app.evaluate(
        `${key}.getAttribute('aria-describedby').split(' ').includes(${element('.key-form-callout')}.id)`
      ),
      'a screen reader reads what to do there with the field'
    )
    await app.waitFor(
      `(() => {
        const form = ${element('.key-form')}.getBoundingClientRect()
        const panels = ${element('.settings-panels')}.getBoundingClientRect()
        return form.top >= panels.top - 1 && form.bottom <= panels.bottom + 1
      })()`,
      'the field in view'
    )
    await pressKey(app, 'Tab', { shift: true })
    await app.waitFor(
      `!${lit} && !${element('.key-form-callout')} && !${element('.key-form')}.contains(document.activeElement)`,
      'lit only until the keyboard leaves it'
    )

    // In the narrowest window every step stays in the card, its picture under its words.
    await viewport(app, 360, 720)
    try {
      await settled(app)
      assert.deepEqual(
        await app.evaluate(`(() => {
          const card = ${guide}.getBoundingClientRect()
          const panels = ${element('.settings-panels')}
          return [...${guide}.querySelectorAll('*:not(svg *)')]
            .filter((el) => {
              const box = el.getBoundingClientRect()
              return box.width && (box.left < card.left - 1 || box.right > card.right + 1)
            })
            .map((el) => el.outerHTML.slice(0, 90))
            .concat(panels.scrollWidth > panels.clientWidth ? ['the tab scrolls sideways'] : [])
        })()`),
        []
      )
      assert.ok(
        await app.evaluate(`[...${guide}.querySelectorAll('.model-guide-step')].every((step) =>
          step.querySelector('.guide-picture').getBoundingClientRect().top >=
            step.querySelector('.model-guide-step-text').getBoundingClientRect().bottom - 1)`),
        'every picture under its words'
      )
    } finally {
      await app.cdp('Emulation.clearDeviceMetricsOverride')
    }
  })

  it('AI: the key is checked, used, tested and removed', async () => {
    await open('ai')
    const keyFor = (provider: LlmProvider): string => field(t.ai.key(PROVIDERS[provider].name))
    const key = keyFor('gemini')
    const keyFocused = `document.activeElement === ${key}`
    const provider = field(t.ai.provider)
    await app.waitFor(hasText(t.ai.inactive), 'AI off')
    await fill(app, key, REFUSED_GEMINI_KEY)
    await press(t.ai.saveKey)
    await app.waitFor(hasText(vi.errors.INVALID_API_KEY), 'refused')
    await app.waitFor(keyFocused, 'the cursor is back in the field')
    await fill(app, key, 'e2e-good-key-000009876')
    await press(t.ai.saveKey)
    await app.waitFor(`${hasText(t.ai.keySaved)} && ${hasText(t.ai.savedKey('9876'))}`, 'saved')
    assert.equal(await app.evaluate(`${key}.value`), '')
    await app.waitFor(`!${element('.settings-panels .model-guide')}`, 'with a model, no guide')
    const [gemini] = (await server<LlmKeysStatus>('/me/llm-keys')).keys
    assert.ok(await app.evaluate(hasText(t.ai.active(gemini.model))))
    await choose(app, field(t.ai.model), gemini.models[1])
    await app.waitFor(hasText(t.ai.active(gemini.models[1])), 'another model')
    const onServer = async (): Promise<string> =>
      (await server<LlmKeysStatus>('/me/llm-keys')).keys[0].model
    for (let i = 0; i < 50 && (await onServer()) !== gemini.models[1]; i++)
      await new Promise((ok) => setTimeout(ok, 100))
    assert.equal(await onServer(), gemini.models[1])

    // The key of another provider brings up that provider; nothing is sent before it is saved.
    await fill(app, key, 'sk-or-v1-0000')
    await app.waitFor(
      `${provider}.value === 'openrouter' && ${keyFor('openrouter')}?.value === 'sk-or-v1-0000'`,
      'recognized'
    )
    await fill(app, keyFor('openrouter'), ' ')
    await choose(app, provider, 'gemini')
    await app.waitFor(hasText(t.ai.active(gemini.models[1])), 'Gemini again')

    for (const [httpStatus, result] of [
      [200, 'ok'],
      [429, 'quota'],
      [503, 'unavailable']
    ] as const) {
      backend.gemini.textStatus = httpStatus
      await press(t.ai.testRun)
      await app.waitFor(hasText(t.ai.results[result]), `test: ${result}`)
    }
    backend.gemini.textStatus = 200

    await press(t.ai.removeKey)
    await pressKey(app, 'Escape')
    await app.waitFor(
      `!${element('.settings-confirm')} && ${dialogOpen}`,
      'Escape only takes the question back'
    )
    await press(t.ai.removeKey)
    await confirm(t.ai.removeKey)
    await app.waitFor(`${hasText(t.ai.inactive)} && ${hasText(t.ai.keyRemoved)}`, 'AI off')
    await app.waitFor(keyFocused, 'ready for another key')
    await app.waitFor(
      `${element('.settings-panels .model-guide')}?.getClientRects().length`,
      'without one, the guide is back'
    )
    const left = await server<LlmKeysStatus>('/me/llm-keys')
    assert.equal(left.active, null)
    assert.ok(left.keys.every((one) => !one.configured))
  })

  it('AI: with a key the assistant does more than the calendar', async () => {
    const request = 'Viết giúp tôi một hàm cộng hai số'
    const code = 'const add = (a, b) => a + b'
    await close()
    const samples = async (items: readonly string[]): Promise<void> => {
      for (const item of items)
        await app.waitFor(button(item, '.suggestions-container'), `the sample "${item}"`)
    }
    await samples(vi.samples.items)
    assert.equal((await ask(request)).intent, 'UNKNOWN')

    await open('ai')
    await fill(app, field(t.ai.key('Gemini')), 'e2e-good-key-000009876')
    await press(t.ai.saveKey)
    await app.waitFor(hasText(t.ai.keySaved), 'saved')
    await close()
    await samples(vi.samples.llmItems)
    backend.gemini.textAnswer = JSON.stringify({
      intent: 'CHAT',
      confidence: 0.95,
      language: 'vi',
      reply: `Đây là hàm bạn cần:\n\`\`\`js\n${code}\n\`\`\`\nBạn cần thêm gì không?`,
      speech: 'Mình đã viết xong hàm cộng hai số.'
    })
    const told = await ask(request)
    assert.equal(told.intent, 'CHAT')
    assert.match(told.text, /^Đây là hàm bạn cần:/)
    const last = `[...document.querySelectorAll('.chat-message')].at(-1)`
    assert.equal(await app.evaluate(`${last}.querySelector('pre').innerText`), code)
    await click(app, button(vi.chat.copyCode, '.chat-message'), 'copy the code')
    await app.waitFor(button(vi.chat.copied), 'copied')
    assert.equal(await inMain('electron.clipboard.readText()'), code)

    // The same conversation, opened again later on, from the panel of the conversations.
    const conversations = async (): Promise<void> => {
      await click(app, button(vi.header.conversations, '.app-header'), 'the conversations')
      await app.waitFor(element('dialog[open].conversation-panel .conversation-new'), 'the list')
    }
    await conversations()
    await click(app, button(vi.conversations.start, '.conversation-panel'), 'a new conversation')
    await app.waitFor(
      `!${element('dialog[open]')} && !${element('.chat-message')}`,
      'an empty chat'
    )
    await conversations()
    await click(app, element('.conversation-panel .conversation-open'), 'the conversation')
    await app.waitFor(
      `[...document.querySelectorAll('.chat-log .code-block pre')].at(-1)?.innerText === ${JSON.stringify(code)}`,
      'code'
    )

    await open('ai')
    await press(t.ai.removeKey)
    await confirm(t.ai.removeKey)
    await app.waitFor(hasText(t.ai.inactive), 'AI off')
    await close()
    await samples(vi.samples.items)
    backend.gemini.textAnswer = ''
  })

  it('speech: Piper reads until Gemini is chosen, which needs a key; the app tells when Piper stood in', async () => {
    const { gemini } = backend
    const { engine, voice, fallback } = t.speech
    const sentences = ['Ngày xưa có một chú mèo.', 'Chú mèo rất thích ngủ.']
    const piper = process.env['PIPER_BINARY_PATH']
    await backend.restart({
      TTS_PROVIDER: 'gemini',
      ...(piper && { TTS_FALLBACK_PROVIDER: 'piper', PIPER_BINARY_PATH: piper })
    })
    /** The radio button of an engine, by its name: a few words under it say what it is. */
    const engineChoice = (name: string): string =>
      `[...document.querySelectorAll('dialog .settings-choices label')].find(l =>
        l.querySelector('span')?.innerText.trim() === ${JSON.stringify(name)} && l.getClientRects().length)?.control`
    const piperChoice = engineChoice(engine.names.piper)
    const geminiChoice = engineChoice(engine.names.gemini)

    await open('speech')
    await app.waitFor(
      `${piperChoice}?.checked && ${geminiChoice}?.disabled && ${hasText(engine.noKey)}`,
      'Gemini waits for a key'
    )
    const hint = await app.evaluate<string>(
      `document.getElementById(${geminiChoice}.closest('[role=radiogroup]').getAttribute('aria-describedby'))?.innerText ?? ''`
    )
    assert.ok(hint.includes(engine.noKey), 'a screen reader says why, too')
    await press(engine.addKey)
    await app.waitFor(
      `document.activeElement?.matches('.settings-tab[aria-selected=true]') && document.activeElement.innerText.trim() === ${JSON.stringify(t.tabs.ai)}`,
      'the AI tab, with the keyboard on it'
    )
    await fill(app, field(t.ai.key('Gemini')), 'e2e-good-key-000009876')
    await press(t.ai.saveKey)
    await app.waitFor(hasText(t.ai.keySaved), 'saved')
    await open('speech')
    await app.waitFor(`${geminiChoice}?.disabled === false`, 'Gemini can be chosen')
    assert.equal(await app.evaluate(`${piperChoice}.checked`), true, 'a key alone changes no voice')
    await saved({ ttsVoiceId: null })

    const speech = sentences.join(' ')
    gemini.textAnswer = JSON.stringify({
      intent: 'CHAT',
      confidence: 0.95,
      language: 'vi',
      reply: speech,
      speech
    })
    /** Length and speed of each sentence of the next answer, once the last one is over. */
    const hear = async (): Promise<[seconds: number, speed?: number][]> => {
      await forgetSounds()
      const before = app.logs.length
      assert.equal((await ask('Kể cho tôi một câu chuyện ngắn')).text, speech)
      const over = (): RegExpExecArray | null =>
        /Completed all 2 sentence\(s\) in (\d+)ms/.exec(app.logs.slice(before).join('\n'))
      for (let i = 0; i < 150 && !over(); i++) await new Promise((r) => setTimeout(r, 100))
      const heard = await app.evaluate<{ seconds: number; speed?: number }[]>(
        'window.sound.played.filter(one => !one.name)'
      )
      const least = heard.reduce((sum, one) => sum + one.seconds / (one.speed ?? 1), 0)
      const took = Number(over()?.[1])
      assert.ok(took >= least * 1000, `heard for ${took} ms, of ${least} s`)
      return heard.map(({ seconds, speed }) => [seconds, speed])
    }
    /** Gemini's two seconds for each sentence, sped up by the app as chosen. */
    const geminiRead: [seconds: number, speed?: number][] = [
      [2, 1.5],
      [2, 1.5]
    ]
    /** One of the server's own voices, which the server speeds up itself. */
    const piperRead = (heard: [seconds: number, speed?: number][]): void => {
      assert.equal(heard.length, 2)
      for (const [seconds, speed] of heard)
        assert.ok(seconds > 0.5 && speed === undefined, 'which it speeds up itself')
    }
    if (piper) {
      await close()
      gemini.spoken.length = 0
      piperRead(await hear())
      assert.deepEqual(gemini.spoken, [], 'nothing went to Google')
      await open('speech')
    }

    await click(app, geminiChoice, engine.names.gemini)
    await app.waitFor(`${field(voice)}?.value.startsWith('gemini-')`, 'a voice of Gemini')
    await saved({ ttsVoiceId: await app.evaluate<string>(`${field(voice)}.value`) })
    assert.ok(
      await app.evaluate(`[...${field(voice)}.options].every(o => o.value.startsWith('gemini-'))`),
      'only the voices of Gemini'
    )
    assert.ok(await app.evaluate(hasText(engine.toGoogle)), 'what is read goes to Google')
    assert.ok(await app.evaluate(hasText('1,50×')), 'the speed chosen before')
    await close()

    gemini.spoken.length = 0
    assert.deepEqual(await hear(), geminiRead)
    assert.deepEqual(gemini.spoken, sentences)
    if (piper) {
      const notice = element('.voice-card .transcription-tts-warning')
      gemini.speechStatus = 429
      piperRead(await hear())
      await app.waitFor(
        `${notice}?.innerText === ${JSON.stringify(fallback.quota)}`,
        'why Piper read it'
      )
      gemini.speechStatus = 200
      assert.deepEqual(await hear(), geminiRead)
      await app.waitFor(`!${notice} && !${hasText(fallback.quota)}`, 'Gemini reads again')
    }

    gemini.textAnswer = ''
    await open('ai')
    await press(t.ai.removeKey)
    await confirm(t.ai.removeKey)
    await app.waitFor(hasText(t.ai.inactive), 'AI off')
    await saved({ ttsVoiceId: null }) // Gemini cannot read without its key
    await open('speech')
    await app.waitFor(
      `${piperChoice}?.checked && ${geminiChoice}?.disabled && ${field(voice)}?.value === '' && ${hasText(engine.noKey)}`,
      'Piper reads again'
    )
    await close()
    await backend.restart({ TTS_PROVIDER: 'mock', TTS_FALLBACK_PROVIDER: 'none' })
  })

  it('AI: the models on this computer are downloaded, used, changed, turned off and deleted', async () => {
    const { local } = t.ai
    /** The row of a model in the list. */
    const row = (model: string): string =>
      `[...document.querySelectorAll('.settings-panels .settings-row')]
        .find(el => el.querySelector('.settings-label')?.innerText === ${JSON.stringify(model)})`
    const inRow = (model: string, label: string): string =>
      `[...${row(model)}.querySelectorAll('button')].find(el => el.innerText.trim() === ${JSON.stringify(label)})`
    const QWEN = 'Qwen3.5 4B'
    const SMALL = 'Qwen3.5 2B'
    const joke = 'Kể cho tôi nghe một câu chuyện cười đi'
    await open('ai')
    await app.waitFor(row(QWEN), 'the list of models')
    // Every model says how large it is, and can be downloaded with one click.
    const gigabytes = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })
    for (const { name, bytes } of LOCAL_MODELS) {
      const size = `${gigabytes.format(bytes / 1e9)} GB`
      assert.ok(
        await app.evaluate(`${row(name)}.innerText.includes(${JSON.stringify(size)})`),
        name
      )
      assert.ok(await app.evaluate(`${inRow(name, local.download)} !== undefined`), name)
    }
    await click(app, inRow(QWEN, local.download), 'download')
    await app.waitFor(hasText(local.progress(0, '0 GB', '3,3 GB')), 'the download starts')
    ollama.advance(0.42)
    await app.waitFor(
      `${element('[role=progressbar]')}?.ariaValueNow === '42' && ${hasText(local.progress(42, '1,4 GB', '3,3 GB'))}`,
      '42 %'
    )
    // Not there yet: the assistant goes on without it.
    await close()
    assert.equal((await ask(joke)).intent, 'UNKNOWN')
    assert.equal(ollama.chats.length, 0)
    await open('ai')
    await app.waitFor(`${element('[role=progressbar]')}?.ariaValueNow === '42'`, 'still at 42 %')
    await press(local.cancelDownload)
    await app.waitFor(inRow(QWEN, local.download), 'cancelled')

    // Closing the settings does not stop it, and it is turned on at the end.
    await click(app, inRow(QWEN, local.download), 'download')
    await app.waitFor(`${element('[role=progressbar]')}`, 'downloading again')
    await close()
    ollama.finish()
    // It is read into memory at once, before anybody asks it anything.
    for (let i = 0; i < 100 && !ollama.loaded; i++) await new Promise((ok) => setTimeout(ok, 50))
    assert.equal(ollama.loaded, true, 'loaded after the download')
    assert.equal(ollama.chats.length, 0)
    // Anybody sees which model answers from now on, and is told that it changed.
    const badge = element('.model-badge')
    await app.waitFor(
      `${badge}?.dataset.model === 'local' && ${badge}.innerText.includes('${QWEN}') &&
        ${hasText(vi.model.toLocal(QWEN))}`,
      'the badge of the local model'
    )
    ollama.answer = JSON.stringify({ intent: 'CHAT', confidence: 0.9, language: 'vi' })
    ollama.words = 'Một con vịt đi vào quán.'
    const told = await ask(joke)
    assert.equal(told.intent, 'CHAT')
    assert.match(told.text, /Một con vịt đi vào quán\./)
    assert.equal(questions(), 1)
    assert.equal(ollama.talks.length, 1)
    const answeredBy = `[...document.querySelectorAll('.chat-message.assistant')].at(-1).querySelector('.answered-by')`
    assert.deepEqual(await app.evaluate(`[${answeredBy}.innerText, ${answeredBy}.dataset.model]`), [
      QWEN,
      'local'
    ])
    // The model reads every command, plain ones and courtesies too; what it cannot read, the rules read instead.
    ollama.answer = 'nonsense'
    assert.equal((await ask('Cho tôi xem lịch ngày mai, nhanh nhé')).intent, 'LIST_EVENTS')
    assert.equal(questions(), 2)
    assert.equal((await ask('Ngày mai tôi có lịch gì?')).intent, 'LIST_EVENTS')
    assert.equal((await ask('Cảm ơn')).intent, 'CHAT')
    assert.equal(questions(), 4)
    assert.equal(await app.evaluate(`${answeredBy} === null`), true, 'the rules answered')

    await click(app, badge, 'the badge')
    await app.waitFor(
      `${element('.engine')}?.getClientRects().length`,
      'the settings of the models'
    )
    const engine = (kind: 'cloud' | 'local'): string => element(`.engine input[value=${kind}]`)
    await app.waitFor(
      `${engine('local')}?.checked && ${hasText(local.memory.loaded)} && ${hasText(local.instead)}`,
      'in use'
    )
    // Tried out: its own words, and how long they took.
    ollama.words = 'Chào bạn, mình là Qwen.'
    await press(local.testRun)
    await app.waitFor(hasText('“Chào bạn, mình là Qwen.”'), 'the model says who it is')

    await click(app, engine('cloud'), 'Cloud')
    await app.waitFor(
      `!${engine('local')}.checked && ${hasText(local.off)} && ${hasText(t.ai.inactive)}`,
      'off'
    )
    // Turned off, it leaves the memory; turned on, it is read again without a question.
    for (let i = 0; i < 100 && ollama.loaded; i++) await new Promise((ok) => setTimeout(ok, 50))
    assert.equal(ollama.loaded, false, 'unloaded when turned off')
    await click(app, engine('local'), 'Local')
    await app.waitFor(`${engine('local')}.checked && ${hasText(local.on)}`, 'on again')
    for (let i = 0; i < 100 && !ollama.loaded; i++) await new Promise((ok) => setTimeout(ok, 50))
    assert.equal(ollama.loaded, true, 'loaded when turned on')
    await click(app, engine('cloud'), 'Cloud')
    await app.waitFor(`!${engine('local')}.checked && ${hasText(local.off)}`, 'off again')
    await close()
    await app.waitFor(
      `${badge}?.dataset.model === 'none' && ${hasText(vi.model.toNone)}`,
      'the badge without a model'
    )
    assert.equal((await ask(joke)).intent, 'UNKNOWN')
    assert.equal(questions(), 4)

    // A second one is downloaded while the first one answers, and takes over only when it is told to.
    await open('ai')
    await click(app, engine('local'), 'Local')
    await app.waitFor(`${engine('local')}.checked && ${hasText(local.on)}`, 'the first one answers')
    await click(app, inRow(SMALL, local.download), 'download another one')
    await app.waitFor(hasText(local.progressHintOther), 'it waits for its turn')
    ollama.finish()
    await app.waitFor(inRow(SMALL, local.use), 'downloaded')
    assert.ok(await app.evaluate(hasText(local.test(QWEN))), 'the first one is still in use')
    await click(app, inRow(SMALL, local.use), 'use the other one')
    await app.waitFor(
      `${inRow(QWEN, local.use)} && !${inRow(SMALL, local.use)} && ${hasText(local.test(SMALL))}`,
      'changed'
    )
    await close()
    await app.waitFor(
      `${badge}.innerText.includes('${SMALL}') && ${hasText(vi.model.toLocal(SMALL))}`,
      'told which one answers now'
    )
    const only = (): boolean => [...ollama.inMemory].join() === 'qwen3.5:2b'
    for (let i = 0; i < 100 && !only(); i++) await new Promise((ok) => setTimeout(ok, 50))
    assert.deepEqual([...ollama.inMemory], ['qwen3.5:2b'], 'only the one in use is in memory')
    ollama.answer = JSON.stringify({ intent: 'CHAT', confidence: 0.9, language: 'vi' })
    assert.equal((await ask(joke)).intent, 'CHAT')
    assert.equal(ollama.talks.at(-1)?.['model'], 'qwen3.5:2b')

    // Deleting one leaves the other: it can be chosen at the top with one click.
    await open('ai')
    await click(app, inRow(SMALL, local.removeButton), 'delete')
    await confirm(local.removeButton)
    await app.waitFor(inRow(SMALL, local.download), 'deleted')
    assert.deepEqual([...ollama.installed], ['qwen3.5:4b'])
    await app.waitFor(`!${engine('local')}.checked && !${engine('local')}.disabled`, 'off')
    await click(app, engine('local'), 'Local')
    await app.waitFor(`${engine('local')}.checked && ${hasText(local.test(QWEN))}`, 'the first one')
    await click(app, inRow(QWEN, local.removeButton), 'delete')
    await confirm(local.removeButton)
    await app.waitFor(inRow(QWEN, local.download), 'deleted as well')
    assert.equal(ollama.installed.size, 0)
    await ollama.close()
    await close()
    // Without Ollama the app offers to get it with the model; here it cannot be downloaded.
    await open('ai')
    await app.waitFor(hasText(local.withRuntime('1,8 GB')), 'Ollama comes with the model')
    await click(app, inRow(QWEN, local.download), 'download Ollama and the model')
    await app.waitFor(
      `${hasText(local.problems['download-failed'])} && ${inRow(QWEN, local.download)}`,
      'it says the download failed'
    )
    await close()
  })

  it('calendar: time zone, usual length and asking first', async () => {
    await open('calendar')
    await choose(app, field(t.calendar.timeZone), 'Asia/Tokyo')
    await choose(app, field(t.calendar.length), '30')
    await click(app, field(t.calendar.confirmation), 'ask first')
    await saved({ timeZone: 'Asia/Tokyo', defaultEventMinutes: 30, requireConfirmation: false })
    await app.waitFor(hasText(t.calendar.confirmationOff), 'what that means')
    await close()
    await app.waitFor(hasText('Asia/Tokyo'), 'the time zone in the header')

    assert.equal((await ask('Tạo lịch họp nhóm ngày mai lúc 9 giờ')).intent, 'CREATE_EVENT')
    const { items } = await server<{
      items: { start: { dateTime: string }; end: { dateTime: string } }[]
    }>('/calendar/events')
    const [{ start, end }] = items
    assert.equal(Date.parse(end.dateTime) - Date.parse(start.dateTime), 30 * 60_000)
    assert.match(start.dateTime, /T09:00.*\+09:00$/)

    assert.match((await ask('Dời họp nhóm ngày mai sang 10 giờ')).text, /10:00/)
    assert.equal(await app.evaluate(`document.querySelectorAll('.pending-btn').length`), 0)
    await open('calendar')
    await click(app, field(t.calendar.confirmation), 'ask first')
    await saved({ requireConfirmation: true })
    await close()
    await ask('Xóa họp nhóm ngày mai')
    await app.waitFor(`document.querySelectorAll('.pending-btn').length === 2`, 'it asks')
    await app.clickButton(vi.chat.cancel)
    await app.waitFor(`document.querySelectorAll('.pending-btn').length === 0`, 'cancelled')
  })

  it('calendar: the arrow keys can run through the time zones', async () => {
    const zone = field(t.calendar.timeZone)
    const before = backend.count('PATCH', '/api/v1/me/settings')
    await open('calendar')
    await app.waitFor(zone, 'the time zones') // the settings of the account are read when the dialog opens
    await app.evaluate(`${zone}.focus()`)
    for (let i = 0; i < 60; i++) await pressKey(app, 'ArrowDown')
    const last = await app.evaluate<string>(`${zone}.value`)
    assert.notEqual(last, 'Asia/Tokyo')
    await saved({ timeZone: last })
    const requests = backend.count('PATCH', '/api/v1/me/settings') - before
    assert.ok(requests < 20, `${requests} requests`)
    await choose(app, zone, 'Asia/Tokyo')
    await saved({ timeZone: 'Asia/Tokyo' })
    assert.equal(await app.evaluate(`!!${element('.settings-error')}`), false)
  })

  it('calendar: connecting Google opens the browser, and can be cancelled', async () => {
    await inMain(`(() => {
        globalThis.opened = []
        electron.shell.openExternal = async (url) => { globalThis.opened.push(url) }
      })()`)
    await open('calendar')
    await app.waitFor(hasText(t.calendar.googleOff), 'the own calendar')
    await press(t.calendar.connect)
    await app.waitFor(hasText(t.calendar.connecting), 'waiting for the browser')
    let url: string | undefined
    for (const deadline = Date.now() + 10_000; !url; [url] = await inMain<string[]>('opened'))
      assert.ok(Date.now() < deadline, 'the browser opens')
    assert.equal(new URL(url).origin, 'https://accounts.google.com')
    await press(t.cancel)
    await app.waitFor(button(t.calendar.connect, '.settings-panels'), 'cancelled')
    assert.ok(await app.evaluate(`!!${dialogOpen} && ${hasText(t.calendar.googleOff)}`))
  })

  it('main window: a click folds a card of a column into one line, and unfolds it', async () => {
    const cards = {
      voice: { card: '.voice-card', title: vi.voice.title, inside: '.vad-subtext' },
      agenda: { card: '.agenda-panel', title: vi.agenda.title, inside: '.agenda-body' },
      samples: {
        card: '.suggestions-container',
        title: vi.samples.title,
        inside: '.suggestion-chip'
      }
    }
    const height = (card: string): string => `${element(card)}.getBoundingClientRect().height`
    const shown = (card: string, inside: string): string =>
      `!!${element(`${card} ${inside}`)}?.getClientRects().length`
    const title = (card: string): string => element(`${card} .fold-btn`)
    const kept = `JSON.parse(localStorage.getItem('voice-calendar-device')).folded.join()`
    if (await app.evaluate(`!!${dialogOpen}`)) await close()
    for (const { card, title: name, inside } of Object.values(cards)) {
      assert.equal(await app.evaluate(`${title(card)}.innerText.trim()`), name)
      assert.equal(await app.evaluate(shown(card, inside)), true, card)
      await click(app, title(card), `fold ${card}`)
      await app.waitFor(`${height(card)} <= 46 && !${shown(card, inside)}`, `${card} is one line`)
      assert.equal(await app.evaluate(`${title(card)}.getAttribute('aria-expanded')`), 'false')
    }
    assert.equal(await app.evaluate(kept), Object.keys(cards).join())
    // The line still tells what matters.
    assert.equal(
      await app.evaluate(`${element('.voice-card .vad-main-text')}.offsetWidth > 0`),
      true
    )
    assert.match(
      await app.evaluate<string>(`${element('.agenda-count')}.innerText`),
      /lịch sắp tới$/
    )

    for (const { card, inside } of Object.values(cards)) {
      await click(app, title(card), `unfold ${card}`)
      await app.waitFor(`${height(card)} > 46 && ${shown(card, inside)}`, `${card} is back`)
    }
    assert.equal(await app.evaluate(kept), '')
  })

  it('feedback: a problem is sent with what is shown, and nothing typed gets lost', async () => {
    const f = t.feedback
    const text = 'Bấm micro mà không nghe gì.\nThử lại vẫn vậy.'
    const message = field(f.message)
    const lines = `[...document.querySelectorAll('.feedback-details li')].map(li => li.innerText)`
    const sent = async (): Promise<{ kind: string; message: string; details: unknown }[]> =>
      (
        await server<{ feedback: { kind: string; message: string; details: unknown }[] }>(
          '/me/export'
        )
      ).feedback
    await open('feedback')
    const canSend = `!!${button(f.send, '.settings-panels')}`
    assert.equal(await app.evaluate(canSend), false, 'nothing to send yet')
    assert.deepEqual(await app.evaluate(lines), [], 'nothing goes with an idea')
    // The details need a scroll bar that the idea does without: the form keeps its width all the same.
    const panels = element('.settings-panels')
    const scrolls = `${panels}.scrollHeight > ${panels}.clientHeight`
    const width = `${message}.getBoundingClientRect().width`
    assert.equal(await app.evaluate(scrolls), false, 'an idea fits in')
    const before = await app.evaluate<number>(width)
    await click(app, field(f.kinds.bug), 'a problem')
    await app.waitFor(`${lines}.length > 1`, 'the details are shown')
    assert.equal(await app.evaluate(scrolls), true, 'a problem does not')
    assert.equal(await app.evaluate<number>(width), before, 'the form keeps its width')
    const shown = await app.evaluate<string[]>(lines)
    assert.equal(shown[0], `${f.version}: ${version}`)
    assert.ok(shown[1].startsWith(`${f.system}: ${process.platform} `), shown[1])

    // Without the server the text stays, also while one looks at the app again.
    await fill(app, message, text)
    await backend.pause()
    await press(f.send)
    await app.waitFor(hasText(vi.errors.BACKEND_UNREACHABLE), 'not sent')
    await app.waitFor(
      `(${element('.settings-panel:not([style*=none]) [role=alert]')}.getBoundingClientRect().bottom <=
        ${element('.settings-panels')}.getBoundingClientRect().bottom)`,
      'the reason is in view'
    )
    await app.waitFor(button(f.copy, '.settings-panels'), 'another way')
    await backend.restart()
    await close()
    await open('feedback')
    assert.equal(await app.evaluate(`${message}.value`), text)
    await app.waitFor(`${lines}.some(line => line.includes('sendFeedback'))`, 'what went wrong')

    await press(f.send)
    await app.waitFor(hasText(f.sent), 'sent')
    assert.equal(await app.evaluate(`${message}.value`), '')
    assert.equal(await app.evaluate(`document.activeElement === ${message}`), true)
    assert.equal(
      await app.evaluate(`(([said]) => said.getBoundingClientRect().bottom <=
        ${element('.settings-panels')}.getBoundingClientRect().bottom)(
          [...document.querySelectorAll('.settings-feedback')].filter(p => p.innerText === ${JSON.stringify(f.sent)}))`),
      true,
      'the thanks are in view'
    )
    const [first] = await sent()
    assert.deepEqual([first.kind, first.message], ['bug', text])
    assert.partialDeepStrictEqual(first.details, { appVersion: version, language: 'vi' })

    // The switch decides, not the kind.
    await click(app, field(f.details), 'no details')
    await app.waitFor(`${lines}.length === 0`, 'no details')
    await fill(app, message, 'Không kèm gì')
    await press(f.send)
    await app.waitFor(hasText(f.sent), 'sent')
    assert.partialDeepStrictEqual((await sent()).at(-1), { message: 'Không kèm gì', details: null })
    await close()
  })

  it('about: version, server and connection', async () => {
    await open('about')
    const row = (label: string): string =>
      `[...document.querySelectorAll('.settings-row')].find(r => r.querySelector('.settings-label')?.innerText === ${JSON.stringify(label)}).innerText`
    assert.ok((await app.evaluate<string>(row(t.about.version))).includes(version))
    assert.ok((await app.evaluate<string>(row(t.about.server))).includes(backend.url))
    const online = t.about.online(0).split('0')[0]
    await app.waitFor(`${row(t.about.connection)}.includes(${JSON.stringify(online)})`, 'online')
    await backend.pause()
    await press(t.about.check)
    await app.waitFor(
      `${row(t.about.connection)}.includes(${JSON.stringify(vi.errors.BACKEND_UNREACHABLE)})`,
      'offline'
    )

    // What belongs to this machine still works without the server; the rest can be loaded again.
    await close()
    await open('general')
    await app.waitFor(hasText(t.loadFailed), 'the account settings are missing')
    await open('appearance')
    await click(app, field(t.appearance.themes.dark), 'dark')
    await app.waitFor(`document.documentElement.dataset.theme === 'dark'`, 'dark theme')
    await backend.restart()
    await press(t.reload)
    await open('general')
    await app.waitFor(`!${hasText(t.loadFailed)} && ${field(t.general.language)}`, 'loaded')
    await open('about')
    await press(t.about.check)
    await app.waitFor(`${row(t.about.connection)}.includes(${JSON.stringify(online)})`, 'online')
  })

  it('keeps everything after a restart, until this machine is reset', async () => {
    await open('appearance')
    await click(app, field(t.appearance.textSizes[115]), 'large text')
    await open('general')
    await click(app, field(t.general.alwaysOnTop), 'stay on top')
    await open('microphone')
    await choose(app, field(t.microphone.shortcut), 'CommandOrControl+Alt+L')
    const stored = `localStorage.getItem('voice-calendar-device')`
    const before = JSON.parse(await app.evaluate<string>(stored)) as Record<string, unknown>
    await new Promise((r) => setTimeout(r, 500))
    logs.push(...app.logs)
    await app.close()
    await launch()
    await app.waitFor(hasText(email), 'still signed in')
    assert.deepEqual(JSON.parse(await app.evaluate<string>(stored)), before)
    const effects = (): Promise<unknown> =>
      inMain(`({
          zoom: Math.round(${WINDOW}.webContents.getZoomFactor() * 100),
          onTop: ${WINDOW}.isAlwaysOnTop(),
          shortcut: electron.globalShortcut.isRegistered('CommandOrControl+Alt+L')
        })`)
    await app.waitFor('devicePixelRatio > 1.1', 'the text size')
    assert.deepEqual(await effects(), { zoom: 115, onTop: true, shortcut: true })
    assert.equal(await app.evaluate('document.documentElement.dataset.theme'), 'dark')
    await open('microphone')
    assert.equal(
      await app.evaluate(`${field(t.microphone.device)}.value`),
      before['microphoneId'],
      'the same microphone'
    )
    assert.equal(await app.evaluate(hasText(t.deviceMissingHint)), false)

    await open('about')
    await press(t.about.resetRun)
    await confirm(t.about.resetRun)
    await app.waitFor(hasText(t.about.resetDone), 'reset')
    await app.waitFor('devicePixelRatio < 1.01', 'the normal text size')
    assert.deepEqual(await effects(), { zoom: 100, onTop: false, shortcut: false })
    await open('speech')
    assert.equal(await app.evaluate(`${field(t.speech.speaker)}.value`), '')
    assert.ok(await app.evaluate(`${hasText('1,00×')} && ${hasText('100%')}`))
    await saved({ timeZone: 'Asia/Tokyo' }) // the account keeps its settings
  })

  it('account: a copy of the data, and clearing the history', async () => {
    const file = join(work, 'copy.json')
    const dialog = (result: string): Promise<unknown> =>
      inMain(`(() => { electron.dialog.showSaveDialog = async () => (${result}) })()`)
    await close()
    await ask('Ngày mai tôi có lịch gì?')
    await open('account')
    await dialog(`{ canceled: true }`)
    await press(t.account.exportRun)
    await app.waitFor(button(t.account.exportRun, '.settings-panels'), 'cancelled')
    assert.equal(await app.evaluate(hasText(t.account.exported)), false)
    await dialog(`{ canceled: false, filePath: ${JSON.stringify(file)} }`)
    await press(t.account.exportRun)
    await app.waitFor(hasText(t.account.exported), 'exported')
    const copy = JSON.parse(readFileSync(file, 'utf8')) as {
      user: { email: string }
      events: { summary: string }[]
      conversations: { messages: { content: string }[] }[]
    }
    assert.equal(copy.user.email, email)
    assert.deepEqual(
      copy.events.map((event) => event.summary),
      ['Họp nhóm']
    )
    assert.ok(copy.conversations.some((one) => one.messages.length > 1))

    await press(t.account.clearRun)
    await confirm(t.account.clearRun)
    await app.waitFor(hasText(t.account.cleared), 'history deleted')
    const { items } = await server<{ items: unknown[] }>('/conversations')
    assert.deepEqual(items, [])
    await close()
    assert.equal(await app.evaluate(`document.querySelectorAll('.chat-message').length`), 0)
    assert.equal((await ask('Ngày mai tôi có lịch gì?')).intent, 'LIST_EVENTS')
  })

  it('account: signing out here, everywhere, and deleting the account', async () => {
    const signedOut = hasText(vi.header.signInGoogle)
    const alive = async (refreshToken: string): Promise<boolean> =>
      (
        await fetch(`${backend.apiUrl}/auth/token`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ grantType: 'refresh_token', refreshToken })
        })
      ).ok

    const kept = await backend.devLogin(email)
    await open('account')
    await press(t.account.signOut)
    await app.waitFor(`${signedOut} && ${hasText(vi.app.signedOut)}`, 'signed out')
    assert.equal(await alive(kept.refreshToken), true, 'other devices stay signed in')

    await signIn()
    const elsewhere = await backend.devLogin(email)
    await open('account')
    await press(t.account.signOutAllConfirm)
    await confirm(t.account.signOutAllConfirm)
    await app.waitFor(`${signedOut} && ${hasText(vi.app.signedOutEverywhere)}`, 'signed out')
    assert.equal(await alive(elsewhere.refreshToken), false, 'other devices are signed out')

    await signIn()
    await open('account')
    await press(t.account.remove)
    const typed = element('.settings-confirm input')
    await fill(app, typed, 'someone-else@example.com')
    assert.equal(await app.evaluate(`!!${button(t.account.removeRun, '.settings-confirm')}`), false)
    await fill(app, typed, email.toUpperCase())
    await confirm(t.account.removeRun)
    await app.waitFor(`${signedOut} && ${hasText(vi.app.accountDeleted)}`, 'account deleted')
    const { settings } = await server<{ settings: UserSettings }>('/me') // a new account by now
    assert.equal(settings.timeZone, 'Asia/Bangkok')
  })

  it('raised no error on the way', () => {
    const errors = [...logs, ...app.logs].filter((line) => /^\[(error|exception)\]/.test(line))
    assert.deepEqual(errors, [])
  })
})
