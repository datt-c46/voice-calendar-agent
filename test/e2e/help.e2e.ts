/**
 * The language asked for at the very first start, and the guides of Help, in the real app with a real server: the
 * picker in English with the flags, the choice kept on this computer and with the account, and guides that send their
 * sentences, have the assistant's question answered, and open Settings or the conversations where they lead. Needs a
 * display (skipped otherwise). Run: pnpm test:e2e
 */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, afterEach, before, describe, it } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { GUIDES, type GuideId } from '../../src/renderer/src/tour/guides'
import type { UserDTO } from '../../src/shared/backend'
import { LANGUAGE_PICKER } from '../../src/shared/i18n'
import { vi } from '../../src/shared/i18n/vi'
import { zh } from '../../src/shared/i18n/zh'
import { startE2EBackend, type E2EBackend } from './backendHarness'
import { launchApp, type ElectronApp, type LaunchOptions } from './electronApp'
import { button, click, element, hasText, pressKey, settled, viewport } from './page'

const APP_DIR = resolve(__dirname, '../..')
const hasDisplay =
  process.platform !== 'linux' || !!process.env['DISPLAY'] || !!process.env['WAYLAND_DISPLAY']

/** Where the pictures to look at go (E2E_SHOTS), else with the rest of the run. */
const shot = (work: string, name: string): string => join(process.env['E2E_SHOTS'] ?? work, name)
const PICKER = element('dialog.language-picker[open]')
const TOUR = element('.tour')
const g = vi.help.guides

describe(
  'first language and Help (GUI)',
  { skip: hasDisplay ? false : 'no display', timeout: 400_000 },
  () => {
    let backend: E2EBackend
    let app: ElectronApp | undefined
    let failures = 0
    const logs: string[] = []
    const work = mkdtempSync(join(tmpdir(), 'vca-help-e2e-'))

    const launch = async (
      email: string,
      profile: string,
      options: Partial<LaunchOptions> = {}
    ): Promise<ElectronApp> => {
      await close()
      app = await launchApp({
        appDir: APP_DIR,
        configHome: join(work, profile),
        env: { VOICE_BACKEND_URL: backend.url, VOICE_BACKEND_DEV_EMAIL: email },
        ...options
      })
      await app.waitFor(element('.command-input'), 'the app')
      await viewport(app, 1280, 800)
      return app
    }
    const close = async (): Promise<void> => {
      logs.push(...(app?.logs ?? []))
      await app?.close()
      app = undefined
    }
    const on = (): ElectronApp => {
      if (!app) throw new Error('the app is not running')
      return app
    }
    const step = (): Promise<string | null> => on().evaluate(`${TOUR}?.dataset.step ?? null`)
    const atStep = async (id: string, timeoutMs?: number): Promise<void> => {
      await on().waitFor(`${TOUR}?.dataset.step === '${id}'`, `the step ${id}`, timeoutMs)
      await settled(on())
    }
    const guideSays = (text: string): Promise<void> =>
      on().waitFor(`${element('.tour-guide')}?.innerText.includes(${JSON.stringify(text)})`, text)
    /** Signed in once per user: the server takes only so many sign-ins a minute. */
    const tokens = new Map<string, string>()
    const tokenOf = async (email: string): Promise<string> => {
      const accessToken = tokens.get(email) ?? (await backend.devLogin(email)).accessToken
      tokens.set(email, accessToken)
      return accessToken
    }
    const accountSettings = async (email: string): Promise<UserDTO['settings']> => {
      const response = await fetch(`${backend.apiUrl}/me`, {
        headers: { authorization: `Bearer ${await tokenOf(email)}` }
      })
      return ((await response.json()) as UserDTO).settings
    }
    const accountLanguage = async (email: string): Promise<string> =>
      (await accountSettings(email)).language
    const startGuide = async (id: string): Promise<void> => {
      await click(on(), element('.help-open'), 'help')
      await on().waitFor(element('dialog.help-panel[open]'), 'the help panel')
      await click(on(), element(`.help-guide[data-guide='${id}']`), id)
      await on().waitFor(`!${element('dialog.help-panel[open]')}`, 'the help panel is closed')
    }
    /** Puts the sentence of the step into the input bar, sends it, and waits for its answer. */
    const sendExample = async (example: string): Promise<void> => {
      await guideSays(example)
      await click(on(), button(vi.tour.fill, '.tour'), 'fill')
      await on().waitFor(
        `${element('.command-input')}.value === ${JSON.stringify(example)}`,
        'the sentence in the input bar'
      )
      await click(on(), button(vi.input.send, '.input-wrapper'), 'send')
    }

    before(async () => {
      await promisify(execFile)('npx', ['electron-vite', 'build'], {
        cwd: APP_DIR,
        timeout: 240_000
      })
      backend = await startE2EBackend({ RATE_LIMIT_MAX: '1000' })
    })

    afterEach(async (context) => {
      const { passed } = context as unknown as { passed?: boolean }
      if (passed === false && failures++ < 3 && app) {
        const file = join(work, `failure-${failures}.png`)
        await app.screenshot(file).catch(() => undefined)
        console.error(`screenshot: ${file}\nrenderer logs:\n${app.logs.slice(-20).join('\n')}`)
      }
    })

    after(async () => {
      await close().catch(() => undefined)
      await backend?.stop()
      if (failures === 0) rmSync(work, { recursive: true, force: true })
      else console.error(logs.slice(-40).join('\n'))
    })

    it('asks for the language first, in English, with flags, and keeps the choice with the account', async () => {
      const email = `first-${randomUUID().slice(0, 8)}@example.com`
      // The account has a language of its own already: the one chosen on this computer wins over it.
      const saved = await fetch(`${backend.apiUrl}/me/settings`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${await tokenOf(email)}`
        },
        body: JSON.stringify({ language: 'en', ttsVoiceId: 'mock-en' })
      })
      assert.equal(saved.status, 200)
      const app = await launch(email, 'first', { newUser: true, chooseLanguage: true })
      await app.waitFor(PICKER, 'the language picker')
      await settled(app)
      const shown = await app.evaluate<{
        lang: string
        title: string
        countries: string[]
        flags: string[]
        checked: string
        tour: boolean
      }>(`(() => {
      const picker = document.querySelector('dialog.language-picker')
      return {
        lang: picker.lang,
        title: picker.querySelector('h2')?.innerText,
        countries: [...picker.querySelectorAll('.language-picker-country')].map((one) => one.innerText),
        flags: [...picker.querySelectorAll('svg.flag')]
          .filter((flag) => flag.getBoundingClientRect().width >= 40)
          .map((flag) => flag.dataset.flag),
        checked: picker.querySelector('input:checked')?.value,
        tour: !!document.querySelector('.tour')
      }
    })()`)
      assert.deepEqual(shown, {
        lang: 'en',
        title: LANGUAGE_PICKER.title,
        countries: ['Vietnam', 'United Kingdom', 'China'],
        flags: ['vi', 'en', 'zh'],
        // The language of this computer when the app speaks it, else Vietnamese.
        checked: shown.checked,
        tour: false
      })
      assert.ok(['vi', 'en', 'zh'].includes(shown.checked), shown.checked)
      // It stays until a language is chosen, with the focus on the language offered.
      for (let i = 0; i < 2; i++) {
        await pressKey(app, 'Escape')
        await delay(300)
        assert.ok(await app.evaluate<boolean>(`!!${PICKER}`), 'Escape does not close it')
      }
      assert.equal(await app.evaluate<string>('document.activeElement.value'), shown.checked)
      assert.equal(await app.evaluate<boolean>(`!!${TOUR}`), false, 'no tour under it')
      await app.screenshot(shot(work, 'language-picker.png'))
      // In a small window, one language a row, all of them and the button on screen.
      await viewport(app, 480, 760)
      await settled(app)
      await app.screenshot(shot(work, 'language-picker-small.png'))
      assert.ok(
        await app.evaluate<boolean>(`(() => {
          const button = document.querySelector('.language-picker-go').getBoundingClientRect()
          return button.bottom <= innerHeight && button.right <= innerWidth
        })()`),
        'the button on screen'
      )
      await viewport(app, 1280, 800)

      await click(app, element(".language-picker label[data-lang='zh']"), 'China')
      await click(app, button(LANGUAGE_PICKER.go, 'dialog.language-picker'), 'continue')
      await app.waitFor(`!${PICKER}`, 'the picker is closed')
      await app.waitFor(`document.documentElement.lang === 'zh'`, 'the app in Chinese')
      // The tour for new users comes after it, in the language chosen.
      await atStep('signIn')
      await guideSays(zh.tour.steps.signIn.text)
      await click(app, button(zh.header.signInDev, '.app-header'), 'dev sign-in')
      await atStep('welcome')
      await guideSays(zh.tour.steps.welcome.title)
      // Signed in after choosing it: the choice goes to the account, not the account's language to the app.
      for (let i = 0; i < 50 && (await accountLanguage(email)) !== 'zh'; i++) await delay(200)
      assert.equal(await accountLanguage(email), 'zh')
      // As in Settings: its English voice does not speak Chinese, and gives way to the server's own.
      assert.equal((await accountSettings(email)).ttsVoiceId, null)
      await delay(500)
      assert.equal(await app.evaluate<string>('document.documentElement.lang'), 'zh')
      // Sent: nothing is left to send, to this account or another one.
      assert.equal(
        await app.evaluate<string | null>(
          `JSON.parse(localStorage.getItem('voice-calendar-device')).languageToAccount`
        ),
        null
      )
      await guideSays(zh.tour.steps.welcome.title)
      await click(app, button(zh.tour.later, '.tour'), 'later')
      await app.waitFor(`!${TOUR}`, 'the tour is closed')

      // Not asked again.
      const origin = await app.evaluate<number>('performance.timeOrigin')
      await app.cdp('Page.reload')
      await app.waitFor(
        `performance.timeOrigin !== ${origin} && !!${element('.command-input')}`,
        'loaded again'
      )
      await delay(800)
      assert.equal(await app.evaluate<boolean>(`!!${PICKER}`), false)
      assert.equal(await app.evaluate<string>('document.documentElement.lang'), 'zh')
      assert.equal(await accountLanguage(email), 'zh')
      await close()
    })

    it('lists the guides by section behind its button, in the header', async () => {
      const email = `help-${randomUUID().slice(0, 8)}@example.com`
      const app = await launch(email, 'help')
      assert.equal(await app.evaluate<boolean>(`!!${PICKER}`), false, 'a language taken as chosen')
      // A guide started while signed out begins with signing in; the notice of that is no answer to its sentence.
      await startGuide('create')
      await atStep('signIn')
      await click(app, button(vi.header.signInDev, '.app-header'), 'dev sign-in')
      await app.waitFor(`${hasText(email)} && ${hasText(vi.app.signedInLocal)}`, 'signed in')
      await atStep('create.say')
      await delay(1500)
      assert.equal(await step(), 'create.say', 'still waiting for the sentence')
      await pressKey(app, 'Escape')
      await app.waitFor(`!${TOUR}`, 'left')
      // The header keeps its name and all of its buttons whole, down to the smallest window.
      for (const width of [360, 400, 440, 480, 560, 640, 860]) {
        await viewport(app, width, 640)
        await settled(app)
        if (width === 360) await app.screenshot(shot(work, 'header-small.png'))
        const wrong = await app.evaluate<string[]>(`(() => {
          const wrong = []
          const title = document.querySelector('.brand-title')
          if (title.scrollWidth > title.clientWidth + 1) wrong.push('the name is cut')
          const name = title.getBoundingClientRect()
          for (const one of document.querySelectorAll('.app-header .workspace-nav > *')) {
            if (!one.getClientRects().length) continue
            const { left, right, top, bottom } = one.getBoundingClientRect()
            const label = one.getAttribute('aria-label') || one.innerText
            if (left < 0 || right > innerWidth) wrong.push(label + ' outside the window')
            if (left < name.right && right > name.left && top < name.bottom && bottom > name.top)
              wrong.push(label + ' over the name')
          }
          for (const needed of ['.settings-open', '.theme-toggle', '.help-open', '.conversations-toggle'])
            if (!document.querySelector(needed)?.getClientRects().length) wrong.push(needed + ' hidden')
          if (document.documentElement.scrollWidth > innerWidth) wrong.push('sideways scrolling')
          return wrong
        })()`)
        assert.deepEqual(wrong, [], `${width} px`)
      }
      await viewport(app, 1280, 800)
      await click(app, element('.help-open'), 'help')
      await app.waitFor(element('dialog.help-panel[open]'), 'the help panel')
      const listed = await app.evaluate<{ sections: string[]; guides: number; label: string }>(`({
      sections: [...document.querySelectorAll('.help-section h3')].map((one) => one.textContent),
      guides: document.querySelectorAll('.help-guide').length,
      label: document.querySelector('.help-open').getAttribute('aria-label')
    })`)
      assert.deepEqual(listed, {
        sections: Object.values(vi.help.sections),
        guides: Object.keys(g).length,
        label: vi.header.help
      })
      await settled(app)
      await app.screenshot(shot(work, 'help-panel.png'))
      await viewport(app, 480, 760)
      await settled(app)
      await app.screenshot(shot(work, 'help-panel-small.png'))
      await viewport(app, 1280, 800)
      await pressKey(app, 'Escape')
      await app.waitFor(`!${element('dialog.help-panel[open]')}`, 'closed by Escape')
    })

    it('leads through a sentence sent to its answer and the event in the calendar', async () => {
      await startGuide('create')
      await atStep('create.say')
      assert.equal(await on().evaluate<string>(`${TOUR}.dataset.guide`), 'create')
      await sendExample(g.create.steps.say.example)
      await atStep('create.answer', 30_000)
      await click(on(), element('.tour-next'), 'next')
      await atStep('create.agenda')
      await on().waitFor(
        `${element('.agenda-panel')}?.innerText.toLowerCase().includes('họp nhóm đồ án')`,
        'the event in the calendar'
      )
      await click(on(), element('.tour-next'), 'finish')
      await on().waitFor(`!${TOUR}`, 'the guide is over')
    })

    it('has the question of the assistant answered in its message', async () => {
      await startGuide('missingTime')
      await sendExample(g.missingTime.steps.say.example)
      await atStep('missingTime.choose', 30_000)
      // The answer can be used, with its choices; the rest of the app cannot.
      assert.equal(await on().evaluate<string | null>(`${TOUR}.dataset.usable ?? null`), '')
      await click(
        on(),
        element('.chat-log > .chat-message.assistant:last-child .choice-list .choice-btn'),
        'the first time offered'
      )
      await atStep('missingTime.answer', 30_000)
      await click(on(), element('.tour-next'), 'finish')
      await on().waitFor(`!${TOUR}`, 'the guide is over')
    })

    it('opens Settings at the row it is about, and ends there', async () => {
      const spotted = (Object.keys(GUIDES) as GuideId[]).flatMap((id) => {
        const opens = GUIDES[id].steps.at(-1)?.opens
        return typeof opens === 'object' && opens.spot ? [{ id, ...opens }] : []
      })
      assert.deepEqual(
        spotted.map(({ id }) => id),
        ['reader', 'microphone', 'google', 'language', 'appearance']
      )
      for (const { id, settings, spot } of spotted) {
        await startGuide(id)
        await atStep(`${id}.open`)
        await click(on(), button(vi.header.settings, '.app-header'), 'settings')
        await on().waitFor(
          element(
            `dialog[open] .settings-panels[data-tab='${settings}'] .settings-row.is-spotted[data-spot='${spot}']`
          ),
          `the row ${spot}, shown first`
        )
        await delay(600)
        assert.equal(await step(), null, 'nothing of the guide over the settings')
        if (id === 'language') await on().screenshot(shot(work, 'help-settings.png'))
        await pressKey(on(), 'Escape')
        await on().waitFor(`!${element('dialog[open]')}`, 'the settings are closed')
        await delay(600)
        assert.equal(await step(), null, 'the guide is over')
      }
    })

    it('opens the conversations, and ends there', async () => {
      await startGuide('conversations')
      await atStep('conversations.open')
      await click(on(), element('.conversations-toggle'), 'conversations')
      await on().waitFor(element('dialog.conversation-panel[open]'), 'the conversations')
      await delay(600)
      assert.equal(await step(), null)
      await pressKey(on(), 'Escape')
      await on().waitFor(`!${element('dialog[open]')}`, 'closed')
      await delay(600)
      assert.equal(await step(), null, 'the guide is over')
    })

    it('starts the tour for new users again from Help', async () => {
      await startGuide('tour')
      await atStep('welcome')
      await pressKey(on(), 'Escape')
      await on().waitFor(`!${TOUR}`, 'left')
    })
  }
)
