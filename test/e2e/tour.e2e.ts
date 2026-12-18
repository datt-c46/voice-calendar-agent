/**
 * The tour for new users in the real app: what is lit and what is dark, trying it by typing and by speaking, the voice
 * of the guide, and its button in the settings. Needs a display (skipped otherwise). Run: pnpm test:e2e
 */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, afterEach, before, describe, it } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { litBox, type Box, type Size } from '../../src/renderer/src/tour/place'
import type { StepId } from '../../src/renderer/src/tour/steps'
import { vi } from '../../src/shared/i18n/vi'
import { PROVIDERS } from '../../src/shared/llmProviders'
import { startE2EBackend, type E2EBackend } from './backendHarness'
import { clipWithPause, launchApp, type ElectronApp } from './electronApp'
import { button, choose, click, element, field, hasText, pressKey, settled, viewport } from './page'

const APP_DIR = resolve(__dirname, '../..')
const SPEECH_WAV = process.env['E2E_SPEECH_WAV'] ?? '/usr/share/sounds/alsa/Front_Center.wav'
const hasDisplay =
  process.platform !== 'linux' || !!process.env['DISPLAY'] || !!process.env['WAYLAND_DISPLAY']

const t = vi.tour
const [SAMPLE] = vi.samples.items
const TOUR = element('.tour')
const NEXT = element('.tour-next')
const SKIP = button(t.skipStep, '.tour')
const FOCUSED = 'document.activeElement'

describe('tour (GUI)', { skip: hasDisplay ? false : 'no display', timeout: 400_000 }, () => {
  let backend: E2EBackend
  let app: ElectronApp
  let failures = 0
  const logs: string[] = []
  const work = mkdtempSync(join(tmpdir(), 'vca-tour-e2e-'))
  const email = `tour-${randomUUID().slice(0, 8)}@example.com`

  const launch = async (): Promise<void> => {
    app = await launchApp({
      appDir: APP_DIR,
      configHome: join(work, 'config'),
      env: { VOICE_BACKEND_URL: backend.url, VOICE_BACKEND_DEV_EMAIL: email },
      newUser: true,
      ...(existsSync(SPEECH_WAV) ? { fakeMicWav: clipWithPause(SPEECH_WAV, work) } : {})
    })
    await app.waitFor(element('.command-input'), 'the app')
    await viewport(app, 1280, 800)
  }

  const step = (): Promise<StepId | null> => app.evaluate(`${TOUR}?.dataset.step ?? null`)
  const atStep = async (id: StepId, timeoutMs?: number): Promise<void> => {
    await app.waitFor(`${TOUR}?.dataset.step === '${id}'`, `the step ${id}`, timeoutMs)
    await settled(app)
  }
  const closed = (): Promise<void> => app.waitFor(`!${TOUR}`, 'the tour is closed')
  const guideSays = (text: string): Promise<void> =>
    app.waitFor(`${element('.tour-guide')}.innerText.includes(${JSON.stringify(text)})`, text)

  /** The controls of the app that a mouse can use, by their names. */
  const usable = (): Promise<string[]> =>
    app.evaluate(`[...document.querySelectorAll('button, input, textarea, select, a[href]')]
      .filter((one) => !one.disabled && !one.closest('.tour'))
      .filter((one) => {
        const { left, top, width, height } = one.getBoundingClientRect()
        return one.contains(document.elementFromPoint(left + width / 2, top + height / 2))
      })
      .map((one) => one.getAttribute('aria-label') || one.innerText.trim() || one.type)`)

  const focusIsIn = (selector: string): Promise<boolean> =>
    app.evaluate(`${FOCUSED}.closest(${JSON.stringify(selector)}) !== null`)

  /** Looks where the light and the guide are: the guide hides nothing of what is lit, and all of it can be read. */
  async function checkLayout(target?: string): Promise<void> {
    const seen = await app.evaluate<{
      light: Box | null
      guide: Box
      target: Box | null
      window: Size
    }>(`(async () => {
        const light = ${element('.tour-light')}
        const guide = ${element('.tour-guide')}
        // What is lit may still move, and the two follow it.
        for (let still = 0; still < 5; still++) {
          await new Promise(requestAnimationFrame)
          if (light.getAnimations().length || guide.getAnimations().length) still = -1
        }
        if (guide.scrollHeight > guide.clientHeight) throw Error('the guide is cut off')
        const box = (one) => {
          const { left, top, width, height } = one.getBoundingClientRect()
          return { left, top, width, height }
        }
        return {
          light: ${TOUR}.hasAttribute('data-lit') ? box(light) : null,
          guide: box(guide),
          target: ${target ? `box(${element(target)})` : 'null'},
          window: { width: innerWidth, height: innerHeight }
        }
      })()`)
    const { light, guide, window } = seen
    const id = await step()
    const where = `${id} ${JSON.stringify(seen)}`
    assert.ok(guide.left >= 0 && guide.left + guide.width <= window.width, where)
    assert.ok(guide.top >= 0 && guide.top + guide.height <= window.height, where)
    assert.equal(light === null, id === 'welcome', where)
    if (!light) return
    assert.ok(
      guide.left >= light.left + light.width ||
        light.left >= guide.left + guide.width ||
        guide.top >= light.top + light.height ||
        light.top >= guide.top + guide.height,
      where
    )
    if (!seen.target) return
    const wanted = litBox(seen.target, window)
    for (const side of ['left', 'top', 'width', 'height'] as const)
      assert.ok(Math.abs(light[side] - wanted[side]) < 1, where)
  }

  const spoken = (): number => backend.count('POST', '/api/v1/tts/synthesize')
  const speaksAgain = async (before: number): Promise<void> => {
    for (let i = 0; i < 100 && spoken() === before; i++) await delay(100)
    assert.ok(spoken() > before, 'the guide speaks')
  }

  const openSettings = async (tab: string): Promise<void> => {
    await click(app, button(vi.header.settings, '.app-header'), 'settings')
    await click(app, button(tab, '.settings-tabs'), tab)
  }
  const replay = async (): Promise<void> => {
    await openSettings(vi.settings.tabs.general)
    await click(app, button(vi.settings.general.tourRun, 'dialog'), 'the tour again')
    await atStep('welcome')
    assert.equal(await app.evaluate(`!!${element('dialog[open]')}`), false, 'settings are closed')
  }
  const leave = async (): Promise<void> => {
    await click(app, button(t.close, '.tour'), 'leave')
    await closed()
  }
  /** On to the next step, by what the guide offers for that. */
  const goOn = async (): Promise<void> => {
    const from = await step()
    await click(app, `${NEXT} ?? ${SKIP}`, `on from ${from}`)
    await app.waitFor(`${TOUR}?.dataset.step !== '${from}'`, `the step after ${from}`)
  }

  before(async () => {
    await promisify(execFile)('npx', ['electron-vite', 'build'], {
      cwd: APP_DIR,
      timeout: 240_000
    })
    // The saved key of Gemini is used only by a server that asks a model.
    backend = await startE2EBackend({ INTENT_EXTRACTOR: 'hybrid', RATE_LIMIT_MAX: '1000' })
    await backend.saveGeminiKey(email)
    await launch()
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
    if (failures === 0) rmSync(work, { recursive: true, force: true })
  })

  it('opens by itself and begins with signing in, the only thing that can be clicked', async () => {
    await atStep('signIn')
    await checkLayout('.sign-in-actions')
    assert.deepEqual(await usable(), [vi.header.signInGoogle, vi.header.signInDev])

    // The server does not speak before that: this step brings its own voice.
    await app.evaluate(`(() => {
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function () {
        this.addEventListener('playing', () => (window.recording = this))
        return play.call(this)
      }
    })()`)
    await click(app, button(t.mute, '.tour'), 'mute')
    await click(app, button(t.unmute, '.tour'), 'unmute')
    await app.waitFor(`window.recording?.currentTime > 0.2`, 'the recorded voice')
    assert.equal(spoken(), 0)

    await click(app, button(vi.header.signInDev, '.app-header'), 'dev sign-in')
    await atStep('welcome')
    await app.waitFor(hasText(vi.app.signedInLocal), 'signed in')
    assert.equal(await app.evaluate('window.recording.paused'), true)
    await checkLayout()
    assert.deepEqual(await usable(), [])
    await speaksAgain(0)
  })

  it('has the AI chosen first, and waits behind the settings opened for that', async () => {
    const spokenBefore = spoken()
    await click(app, button(t.start, '.tour'), 'start')
    await atStep('model')
    await checkLayout('.settings-open')
    assert.deepEqual(await usable(), [vi.header.settings])
    await speaksAgain(spokenBefore)
    // The user of these tests has a key of Gemini: the guide names it, and they may go on without a change.
    await guideSays(t.steps.model.cloud(PROVIDERS.gemini.name))
    assert.ok(await focusIsIn('.tour-next'))
    assert.equal(await app.evaluate(`!!${SKIP}`), false, 'nothing to skip')

    // The lit button opens Settings on the AI tab, with the guide to a model on Cloud, and no tour over them.
    await click(app, button(vi.header.settings, '.app-header'), 'settings')
    await app.waitFor(
      `${element("dialog[open] .settings-panels[data-tab='ai'] .model-guide")}?.getClientRects().length`,
      'the AI tab with the guide to a model'
    )
    assert.equal(
      await app.evaluate(`${element('dialog[open] .model-guide input[value=cloud]')}.checked`),
      true,
      'the guide on Cloud'
    )
    await delay(600) // longer than a step that is done waits to move on
    assert.equal(await step(), null, 'nothing of the tour over the settings')

    // The keys belong to Settings meanwhile: Escape closes them, not the tour, which goes on where it was.
    const before = spoken()
    await pressKey(app, 'Escape')
    await app.waitFor(`!${element('dialog[open]')}`, 'the settings are closed')
    await atStep('sample')
    await speaksAgain(before)
    assert.ok(await focusIsIn('.suggestion-chip'))
  })

  it('leads through a typed command to its answer', async () => {
    await atStep('sample')
    await checkLayout('.suggestion-chip')
    assert.deepEqual(await usable(), [SAMPLE])

    await click(app, element('.suggestion-chip'), 'the sample')
    await atStep('send')
    await checkLayout('.send-btn')
    assert.deepEqual(await usable(), [vi.input.send])

    await click(app, element('.send-btn'), 'send')
    await atStep('answer')
    assert.equal((await app.lastAssistant()).intent, 'LIST_EVENTS')
    await checkLayout('.chat-log > .chat-message.assistant:last-child .message-box')
    assert.deepEqual(await usable(), [])
  })

  it('leads through a spoken command, and has the microphone switched off', async (context) => {
    await click(app, NEXT, 'next')
    await atStep('mic')
    await checkLayout('.mic-btn')
    assert.deepEqual(await usable(), [vi.mic.start])
    if (!existsSync(SPEECH_WAV)) {
      context.skip('no recording of somebody talking')
      await click(app, SKIP, 'skip')
      return
    }
    backend.gemini.transcripts.push('Ngày mai tôi có lịch gì')
    const answers = await app.assistantCount()
    await click(app, element('.mic-btn'), 'the microphone')
    await guideSays(t.steps.mic.say)
    await guideSays(SAMPLE)
    await atStep('micOff', 45_000)
    assert.equal(await app.assistantCount(), answers + 1)
    assert.deepEqual(await usable(), [vi.mic.stop])
    await click(app, element('.mic-btn'), 'the microphone')
    await app.waitFor(`${TOUR}.dataset.step !== 'micOff'`, 'the step after it')
    assert.equal(await app.evaluate(`!!${button(vi.mic.start)}`), true)
  })

  it('shows the rest of the app, and leaves the user in the input field', async () => {
    const targets: Partial<Record<StepId, string>> = {
      wake: '.wake-setting',
      agenda: '.agenda-panel',
      conversations: '.conversations-toggle',
      settings: '.settings-open'
    }
    const path: (StepId | null)[] = []
    for (let id = await step(); id !== null; id = await step()) {
      path.push(id)
      await checkLayout(targets[id])
      assert.ok(await focusIsIn('.tour-next'), `the focus at ${id}`)
      await goOn()
    }
    // Without the speech model on this computer there is no wake phrase to switch on.
    assert.deepEqual(
      path.filter((id) => id !== 'wake'),
      ['agenda', 'conversations', 'settings']
    )
    await app.waitFor(`${FOCUSED} === ${element('.command-input')}`, 'the focus in the field')
    assert.ok((await usable()).length > 10)
  })

  it('does not come back by itself', async () => {
    logs.push(...app.logs)
    await app.close()
    await launch()
    await app.waitFor(`${hasText(email)} || ${hasText(vi.header.signInDev)}`, 'the header')
    if (await app.evaluate(`!!${button(vi.header.signInDev)}`)) {
      // The session is not kept where the system cannot encrypt it.
      await click(app, button(vi.header.signInDev), 'dev sign-in')
      await app.waitFor(hasText(email), 'signed in')
    }
    await delay(500)
    assert.equal(await step(), null)
  })

  it('starts again from the settings, in a new conversation, and can be done with the keyboard', async () => {
    await app.typeCommand('Tuần này tôi có lịch gì?')
    await app.waitFor(element('.chat-message.user'), 'the command')
    await replay()
    assert.equal(await app.evaluate(`!!${element('.chat-message')}`), false, 'a new conversation')

    // Round and round in the guide; what is dark gets neither the focus nor what is typed.
    assert.ok(await focusIsIn('.tour-next'))
    for (const shift of [false, true])
      for (let i = 0; i < 6; i++) {
        await pressKey(app, 'Tab', { shift })
        assert.ok(await focusIsIn('.tour-guide'), `Tab ${i}`)
      }
    await app.evaluate(`${NEXT}.focus()`)
    await pressKey(app, 'Enter')
    await atStep('model')
    // The lit button of Settings is within reach too; Next goes on without it.
    assert.ok(await focusIsIn('.tour-next'))
    await pressKey(app, 'Tab')
    assert.ok(await focusIsIn('.settings-open'), 'Tab to the lit button')
    await pressKey(app, 'Tab', { shift: true })
    assert.ok(await focusIsIn('.tour-next'), 'and back')
    await pressKey(app, 'Enter')
    await atStep('sample')
    assert.ok(await focusIsIn('.suggestion-chip'))
    await pressKey(app, 'Enter')
    await atStep('send')
    assert.equal(await app.evaluate(`${element('.command-input')}.value`), SAMPLE)
    assert.ok(await focusIsIn('.send-btn'))
    await pressKey(app, 'Enter')
    await atStep('answer')
    await pressKey(app, 'Escape')
    await closed()
    await app.waitFor(`${FOCUSED} === ${element('.command-input')}`, 'the focus in the field')
  })

  it('does not leave the microphone on', async () => {
    await replay()
    await goOn()
    await goOn()
    await click(app, SKIP, 'skip')
    await atStep('mic')
    await click(app, element('.mic-btn'), 'the microphone')
    await guideSays(t.steps.mic.say)
    await leave()
    await app.waitFor(button(vi.mic.start), 'the microphone is off')
  })

  it('keeps quiet when the guide is muted, or when nothing is to be read aloud', async () => {
    await replay()
    await speaksAgain(spoken())
    await click(app, button(t.mute, '.tour'), 'mute')
    const before = spoken()
    await goOn()
    await delay(1500)
    assert.equal(spoken(), before)
    await click(app, button(t.unmute, '.tour'), 'unmute')
    await speaksAgain(before)
    await leave()

    await openSettings(vi.settings.tabs.speech)
    await choose(app, field(vi.settings.speech.speak), 'never')
    await click(app, button(vi.app.close, 'dialog'), 'close')
    const last = spoken()
    await replay()
    await app.waitFor(button(t.unmute, '.tour'), 'a guide that is muted from the start')
    await delay(1500)
    assert.equal(spoken(), last)
    await leave()
  })

  it('waits for a start with the server, unless it is asked for', async () => {
    const { length } = app.logs
    await app.evaluate(`(() => {
      const key = 'voice-calendar-device'
      const stored = JSON.parse(localStorage.getItem(key))
      localStorage.setItem(key, JSON.stringify({ ...stored, tourSeen: false }))
    })()`)
    await backend.pause()
    await app.cdp('Page.reload')
    await app.waitFor(hasText(vi.header.unreachable), 'the server is missed')
    await delay(500)
    assert.equal(await step(), null)
    await backend.restart()
    await app.cdp('Page.reload')
    await atStep('welcome')
    await leave()

    await backend.pause()
    await app.cdp('Page.reload')
    await app.waitFor(hasText(vi.header.unreachable), 'the server is missed')
    await replay()
    await leave()
    await backend.restart()
    await app.cdp('Page.reload')
    await app.waitFor(`${hasText(email)} && !${hasText(vi.header.unreachable)}`, 'the server')
    app.logs.splice(length) // what failed without the server is told there
  })

  it('ends where the settings are opened', async () => {
    await replay()
    while ((await step()) !== 'settings') await goOn()
    await checkLayout('.settings-open')
    assert.deepEqual(await usable(), [vi.header.settings])
    await click(app, button(vi.header.settings, '.app-header'), 'settings')
    await app.waitFor(element('dialog[open] .settings'), 'settings')
    assert.equal(await step(), null)
    await click(app, button(vi.app.close, 'dialog'), 'close')
    await delay(300)
    assert.equal(await step(), null)
  })

  it('fits into a small window, where the sentence is typed or filled in', async () => {
    for (const [width, height] of [
      [360, 640],
      [640, 560],
      [900, 600]
    ]) {
      await viewport(app, 1280, 800)
      await replay()
      await viewport(app, width, height)
      const path: (StepId | null)[] = []
      for (let id = await step(); id !== null; id = await step()) {
        path.push(id)
        await checkLayout()
        if (id !== 'write') {
          await goOn()
          continue
        }
        assert.ok(await focusIsIn('.command-input'), 'the focus in the field')
        await click(app, button(t.fill, '.tour'), 'fill in')
        await app.waitFor(
          `${element('.command-input')}.value === ${JSON.stringify(SAMPLE)}`,
          SAMPLE
        )
        await checkLayout('.input-wrapper')
        await click(app, element('.send-btn'), 'send')
        await atStep('answer')
      }
      const typed = width < 900
      assert.deepEqual(path.slice(0, 4), [
        'welcome',
        'model',
        ...(typed ? ['write', 'answer'] : ['sample', 'mic'])
      ])
      assert.deepEqual(path.slice(-2), ['conversations', 'settings'])
    }
    await viewport(app, 1280, 800)
  })

  it('leaves no errors behind', () => {
    const errors = [...logs, ...app.logs].filter((line) => /^\[(error|exception)\]/.test(line))
    assert.deepEqual(errors, [])
  })
})
