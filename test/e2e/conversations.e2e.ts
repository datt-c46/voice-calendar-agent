/**
 * The conversations, in the panel that their button in the header opens, through the real app and a real voice-backend:
 * every start of the app begins a new one, and an earlier one goes on where it was left. Needs a display (skipped
 * otherwise). Run: pnpm test:e2e
 * With E2E_SHOTS=<folder> it also saves pictures of the window at several sizes, in both themes.
 */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, afterEach, before, describe, it } from 'node:test'
import { promisify } from 'node:util'
import { DEFAULT_LOCAL_MODEL } from '../../src/shared/localModels'
import type { ConversationMessage, ConversationSummary } from '../../src/shared/backend'
import { vi } from '../../src/shared/i18n/vi'
import { startFakeOllama, type FakeOllama } from '../helpers/fakeOllama'
import { startE2EBackend, type E2EBackend } from './backendHarness'
import { answeredSince, launchApp, type ElectronApp } from './electronApp'
import { button, click, element, hasText, pressKey, settled, viewport } from './page'

const APP_DIR = resolve(__dirname, '../..')
const SHOTS = process.env['E2E_SHOTS']
const hasDisplay =
  process.platform !== 'linux' || !!process.env['DISPLAY'] || !!process.env['WAYLAND_DISPLAY']

const t = vi.conversations
const MEETING = 'Tạo lịch họp nhóm ngày mai lúc 9 giờ'
const LUNCH = 'Tạo lịch ăn trưa ngày mai lúc 12 giờ'
const CALL = 'Tạo lịch gọi Alice'
const JOKE = 'Kể cho tôi nghe một câu chuyện cười đi'
const PUNCHLINE = 'Một con vịt đi vào quán cà phê.'
const TOMORROW = 'Ngày mai tôi có lịch gì?'

/** A conversation in the list, without its date. */
const row = (title: string): string =>
  `[...document.querySelectorAll('.conversation-open')].find(x => x.querySelector('.conversation-title').innerText === ${JSON.stringify(title)})`
const firstTitle = `document.querySelector('.conversation-title')?.innerText`
const input = element('.command-input')
const panel = element('dialog[open].conversation-panel')
const toggle = button(vi.header.conversations, '.app-header')
const last = `[...document.querySelectorAll('.chat-message')].at(-1)`
const confirmButtons = `document.querySelectorAll('.pending-btn').length`

describe(
  'conversations (GUI)',
  { skip: hasDisplay ? false : 'no display', timeout: 300_000 },
  () => {
    let backend: E2EBackend
    let ollama: FakeOllama
    let app: ElectronApp
    let token: string
    let failures = 0
    const work = mkdtempSync(join(tmpdir(), 'vca-conversations-e2e-'))
    const email = `talks-${randomUUID().slice(0, 8)}@example.com`

    /** The conversations as another device of the same user sees and changes them. */
    const server = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
      const res = await fetch(`${backend.apiUrl}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(body ? { 'content-type': 'application/json' } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {})
      })
      const answer = await res.text()
      assert.ok(res.ok, `${method} ${path}: ${res.status} ${answer}`)
      return (answer ? JSON.parse(answer) : undefined) as T
    }
    const stored = async (): Promise<ConversationSummary[]> =>
      (await server<{ items: ConversationSummary[] }>('GET', '/conversations?limit=100')).items
    const storedMessages = async (title: string): Promise<ConversationMessage[]> => {
      const known = (await stored()).find((one) => one.title === title)
      assert.ok(known, title)
      const path = `/conversations/${known.id}/messages?limit=100`
      return (await server<{ items: ConversationMessage[] }>('GET', path)).items
    }

    const launch = async (): Promise<void> => {
      app = await launchApp({
        appDir: APP_DIR,
        configHome: join(work, 'config'),
        env: {
          VOICE_BACKEND_URL: backend.url,
          VOICE_BACKEND_DEV_EMAIL: email,
          VOICE_CALENDAR_OLLAMA_URL: ollama.url
        }
      })
      await app.waitFor(element('.command-input'), 'the app')
      await viewport(app, 1280, 800)
    }
    /** Opens the panel of the conversations with the button in the header, unless it is open. */
    const openList = async (): Promise<void> => {
      if (await app.evaluate<boolean>(`!!${panel}`)) return
      await click(app, toggle, 'the conversations')
      await app.waitFor(`${panel} && ${element('.conversation-new')}`, 'the list')
    }
    /** Closes it as a user of the keyboard does. */
    const closeList = async (): Promise<void> => {
      if (!(await app.evaluate<boolean>(`!!${panel}`))) return
      await pressKey(app, 'Escape')
      await app.waitFor(`!${panel}`, 'the list closed')
    }
    const titles = async (): Promise<string[]> => {
      await openList()
      return app.evaluate(
        `[...document.querySelectorAll('.conversation-title')].map(x => x.innerText)`
      )
    }
    /** What the list marks as the one on screen. */
    const current = async (): Promise<string[]> => {
      await openList()
      return app.evaluate(
        `[...document.querySelectorAll('.conversations [aria-current]')].map(x => (x.querySelector('.conversation-title') ?? x).innerText)`
      )
    }
    /** Waits until the list shows what it is about. */
    const listed = async (expression: string, label: string, timeoutMs?: number): Promise<void> => {
      await openList()
      await app.waitFor(expression, label, timeoutMs)
    }
    const bubbles = (): Promise<string[]> =>
      app.evaluate(`[...document.querySelectorAll('.message-bubble')].map(x => x.innerText)`)
    /** Types and sends, as the user does: the panel lies over the field, so it is closed first. */
    const ask = async (text: string): Promise<{ text: string; intent: string }> => {
      await closeList()
      const before = await app.assistantCount()
      await app.typeCommand(text)
      await app.waitFor(answeredSince(before), `answer to "${text}"`, 30_000)
      return app.lastAssistant()
    }
    /** A choice in the panel closes it. */
    const startNew = async (): Promise<void> => {
      await openList()
      await click(app, button(t.start, '.conversation-panel'), t.start)
      await app.waitFor(`!${panel} && !${element('.chat-message')}`, 'an empty chat')
    }
    const reopen = async (title: string): Promise<void> => {
      await openList()
      await click(app, row(title), title)
      await app.waitFor(`!${panel} && ${element('.chat-message')}`, `the messages of "${title}"`)
    }

    /** Leaves the window at the last of the sizes. */
    const shoot = async (name: string, sizes = [[1280, 800]]): Promise<void> => {
      if (!SHOTS) return
      const theme = await app.evaluate<string>('document.documentElement.dataset.theme')
      for (const shown of ['light', 'dark']) {
        await app.evaluate(`document.documentElement.dataset.theme = '${shown}'`)
        for (const [width, height] of sizes) {
          await viewport(app, width, height)
          await new Promise((r) => setTimeout(r, 500)) // colours and scrolling settle
          await app.screenshot(join(SHOTS, `${name}-${width}-${shown}.png`))
        }
      }
      await app.evaluate(`document.documentElement.dataset.theme = '${theme}'`)
    }

    before(async () => {
      if (SHOTS) mkdirSync(SHOTS, { recursive: true })
      await promisify(execFile)('npx', ['electron-vite', 'build'], {
        cwd: APP_DIR,
        timeout: 240_000
      })
      ollama = await startFakeOllama()
      backend = await startE2EBackend({ INTENT_EXTRACTOR: 'hybrid', RATE_LIMIT_MAX: '1000' })
      await backend.saveGeminiKey(email)
      token = (await backend.devLogin(email)).accessToken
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
      await ollama?.close()
      if (failures === 0) rmSync(work, { recursive: true, force: true })
    })

    it('has no list before signing in, and an empty one after the first time', async () => {
      await app.waitFor(button(vi.header.signInDev), 'signed out')
      assert.equal(
        await app.evaluate(`!!${element('.conversations-toggle, .conversations')}`),
        false
      )
      await click(app, button(vi.header.signInDev), 'dev sign-in')
      await app.waitFor(hasText(vi.app.signedInLocal), 'signed in')
      assert.equal(await app.evaluate(`!!${panel}`), false, 'the list waits behind its button')
      await listed(hasText(t.none), 'no conversation yet')
      assert.deepEqual(await current(), [t.start])
    })

    it('puts a conversation in the list with its first answer', async () => {
      assert.equal((await ask(MEETING)).intent, 'CREATE_EVENT')
      await listed(row(MEETING), 'the first conversation')
      assert.deepEqual(await current(), [MEETING])
      assert.equal(
        await app.evaluate(`${element('.conversation-period')}.innerText`),
        t.periods.today
      )
      assert.equal(await app.evaluate(hasText(t.none)), false)

      await startNew()
      await app.waitFor(`document.activeElement === ${input}`, 'ready to type')
      assert.deepEqual(await current(), [t.start])
      assert.equal((await stored()).length, 1, 'an empty conversation is not kept')
      assert.equal((await ask(LUNCH)).intent, 'CREATE_EVENT')
      await listed(row(LUNCH), 'the second one')
      assert.deepEqual(await titles(), [LUNCH, MEETING])
      assert.deepEqual(await current(), [LUNCH])
    })

    it('goes on with an earlier conversation', async () => {
      await reopen(MEETING)
      const [asked, told, ...more] = await bubbles()
      assert.equal(asked, MEETING)
      assert.match(told, /Đã tạo lịch "Họp nhóm"/)
      assert.match(told, /09:00 – \d{2}:\d{2}/, 'the card of the event')
      assert.deepEqual(more, [])
      assert.equal(await app.evaluate(`${last}.dataset.kind`), 'created')
      await app.waitFor(`document.activeElement === ${input}`, 'ready to go on')
      await shoot('1-reopened')

      assert.equal((await ask(TOMORROW)).intent, 'LIST_EVENTS')
      await listed(`${firstTitle} === ${JSON.stringify(MEETING)}`, 'it moves to the top')
      assert.deepEqual(await titles(), [MEETING, LUNCH])
      assert.deepEqual(
        (await storedMessages(MEETING)).filter(({ role }) => role === 'user').map((m) => m.content),
        [MEETING, TOMORROW]
      )
      assert.equal((await storedMessages(LUNCH)).length, 2)
    })

    it('keeps a question that waits for "Xác nhận" in its conversation', async () => {
      await ask('Xóa họp nhóm ngày mai')
      assert.equal(await app.evaluate(confirmButtons), 2)
      await reopen(LUNCH)
      assert.equal(await app.evaluate(confirmButtons), 0)
      await reopen(MEETING)
      assert.equal(await app.evaluate(confirmButtons), 2)
      assert.equal(await app.evaluate(`${last}.dataset.kind`), 'question')
      await shoot('2-question')
      const before = await app.assistantCount()
      await click(app, button(vi.chat.confirm, '.pending-actions'), 'confirm')
      await app.waitFor(answeredSince(before), 'the answer to the click')
      assert.match((await app.lastAssistant()).text, /Đã xóa lịch "Họp nhóm"/)

      // The same with a word instead of a click.
      await reopen(LUNCH)
      await ask('Xóa lịch ăn trưa ngày mai')
      await startNew()
      await reopen(LUNCH)
      const yes = await ask('có')
      assert.equal(yes.intent, 'CONFIRM_ACTION')
      assert.match(yes.text, /Đã xóa lịch "Ăn trưa"/)
      for (const title of [MEETING, LUNCH]) {
        await reopen(title)
        assert.equal(await app.evaluate(`${last}.dataset.kind`), 'deleted', title)
        assert.equal(await app.evaluate(confirmButtons), 0, `${title}: nothing waits any more`)
      }
      const { items } = await server<{ items: unknown[] }>('GET', '/calendar/events')
      assert.deepEqual(items, [])
    })

    it('answers a question of an earlier conversation by its number', async () => {
      await startNew()
      await ask(CALL)
      const offered = await app.evaluate<number>(`document.querySelectorAll('.choice-btn').length`)
      assert.ok(offered > 1, 'the starts it offers')
      await reopen(LUNCH)
      await reopen(CALL)
      const { text } = await app.lastAssistant()
      assert.match(text, /^1\. /m, 'the starts are lines of text now')
      assert.equal(await app.evaluate(`!!${element('.choice-list')}`), false)
      const made = await ask('số 1')
      assert.equal(made.intent, 'CREATE_EVENT', made.text)
      assert.match(made.text, /Đã tạo lịch "Gọi Alice"/)
    })

    it('keeps an answer that comes later in the conversation it belongs to', async () => {
      let answered = (): void => undefined
      const think = (): void => {
        backend.gemini.thinking = new Promise((done) => (answered = done))
      }
      backend.gemini.textAnswer = JSON.stringify({
        intent: 'CHAT',
        confidence: 0.95,
        language: 'vi',
        reply: PUNCHLINE
      })
      await startNew()
      think()
      await app.typeCommand(JOKE)
      await app.waitFor(hasText(vi.chat.working), 'the answer is awaited')
      await reopen(MEETING)
      const before = await bubbles()
      assert.ok(!before.includes(vi.chat.working), 'nothing is awaited here')
      answered()
      await listed(row(JOKE), 'the conversation of the late answer')
      assert.deepEqual(await bubbles(), before)
      assert.deepEqual(await current(), [MEETING])
      await reopen(JOKE)
      assert.deepEqual(await bubbles(), [JOKE, PUNCHLINE])

      // The user is back before the answer.
      think()
      await app.typeCommand('Kể thêm một chuyện nữa đi')
      await app.waitFor(hasText(vi.chat.working), 'the next answer is awaited')
      await reopen(MEETING)
      await reopen(JOKE)
      assert.equal((await bubbles()).length, 2)
      answered()
      await app.waitFor(`document.querySelectorAll('.message-bubble').length === 4`, 'it appears')
      backend.gemini.textAnswer = ''
      backend.gemini.thinking = undefined
    })

    it('begins a new conversation when the app is started again', async () => {
      // The app is closed with the list open.
      const known = await titles()
      await app.close()
      await launch()
      await app.waitFor(`${hasText(email)} && ${toggle}`, 'still signed in')
      assert.equal(await app.evaluate(`!!${element('.chat-message')}`), false, 'an empty chat')
      assert.equal(await app.evaluate(`!!${panel}`), false, 'the list is closed again')
      await listed(row(JOKE), 'the earlier conversations')
      assert.deepEqual(await titles(), known)
      assert.deepEqual(await current(), [t.start])
      await ask(TOMORROW)
      await listed(row(TOMORROW), 'a conversation of its own')
      assert.deepEqual(await titles(), [TOMORROW, ...known])
    })

    it('deletes a conversation after asking', async () => {
      const remove = async (title: string): Promise<void> => {
        await openList()
        await app.evaluate(`${row(title)}.scrollIntoView({ block: 'center' })`)
        await click(app, button(t.remove(title), '.conversations'), 'delete')
        await app.waitFor(hasText(t.removeText), 'it asks first')
      }
      const known = await titles()
      await remove(CALL)
      await shoot('3-delete')
      await click(app, button(t.cancel, '.conversation-confirm'), 'cancel')
      await app.waitFor(`!${element('.conversation-confirm')}`, 'cancelled')
      assert.deepEqual(await titles(), known)
      assert.ok(
        await app.evaluate(
          `document.activeElement === ${button(t.remove(CALL), '.conversations')}`
        ),
        'the focus is back where it was'
      )

      await remove(CALL)
      await click(app, button(t.removeConfirm, '.conversation-confirm'), 'delete for good')
      await app.waitFor(`!${row(CALL)}`, 'deleted')
      assert.deepEqual(await current(), [TOMORROW], 'the one on screen stays')
      assert.equal(
        await app.evaluate(
          `document.activeElement.querySelector('.conversation-title')?.innerText`
        ),
        known[known.indexOf(CALL) + 1],
        'the focus goes on to the next one'
      )

      await remove(TOMORROW)
      await click(app, button(t.removeConfirm, '.conversation-confirm'), 'delete the one on screen')
      await app.waitFor(`!${row(TOMORROW)} && !${element('.chat-message')}`, 'a new one instead')
      assert.deepEqual(await current(), [t.start])
      const left = known.filter((title) => title !== CALL && title !== TOMORROW)
      assert.deepEqual(await titles(), left)
      assert.deepEqual(
        (await stored()).map(({ title }) => title),
        left
      )
    })

    it('says so when a conversation cannot be read, or is gone', async () => {
      await backend.pause()
      await openList()
      await click(app, row(MEETING), MEETING)
      await app.waitFor(`!${panel} && ${hasText(t.messagesFailed)}`, 'the server is away')
      await shoot('4-failed')
      await backend.restart()
      await click(app, button(t.retry, '.chat-feed'), 'try again')
      await app.waitFor(
        `${element('.chat-message')} && !${hasText(t.messagesFailed)}`,
        'its messages'
      )
      assert.equal((await bubbles())[0], MEETING)

      const deleteElsewhere = async (title: string): Promise<void> => {
        const gone = (await stored()).find((one) => one.title === title)
        await server('DELETE', `/conversations/${gone?.id}`)
      }
      await deleteElsewhere(LUNCH)
      await openList()
      await click(app, row(LUNCH), LUNCH)
      await app.waitFor(hasText(t.gone), 'deleted on another device')
      await listed(`!${row(LUNCH)}`, 'out of the list')
      assert.deepEqual(await current(), [t.start])

      // The same while it is on screen: what was typed can be sent again, in a new one.
      await reopen(JOKE)
      await deleteElsewhere(JOKE)
      await app.typeCommand(TOMORROW)
      await app.waitFor(hasText(t.gone), 'deleted while it was open')
      await listed(`!${row(JOKE)}`, 'out of the list')
      assert.deepEqual(await current(), [t.start])
      assert.equal(await app.evaluate(`${input}.value`), TOMORROW)
      await closeList()
      await app.evaluate(`document.querySelector('.input-footer form').requestSubmit()`)
      await listed(row(TOMORROW), 'a conversation of its own')
    })

    it('reads older conversations on demand', async () => {
      const texts = Array.from({ length: 25 }, (_, i) => `Xin chào lần thứ ${i + 1}`)
      for (const text of texts) await server('POST', '/agent/command', { text })
      const all = (await stored()).map(({ title }) => title)
      assert.deepEqual(all.slice(0, 25), [...texts].reverse())

      await startNew()
      await ask(TOMORROW) // brings the list up to date
      await listed(`${row(TOMORROW)} && ${button(t.more, '.conversations')}`, 'the newest ones')
      assert.equal((await titles()).length, 20)
      await click(app, button(t.more, '.conversations'), t.more)
      await app.waitFor(row(all[all.length - 1]), 'all of them')
      assert.equal(await app.evaluate(`!!${button(t.more, '.conversations')}`), false)
      assert.deepEqual(await titles(), [TOMORROW, ...all])
      await app.evaluate(`document.querySelector('.conversation-scroll').scrollTo(0, 0)`)
      await shoot('5-many', [
        [1600, 900],
        [1120, 640],
        [1280, 800]
      ])

      // An old one that goes on moves to the top, and the others stay where they are.
      await reopen(MEETING)
      await ask(TOMORROW)
      await listed(`${firstTitle} === ${JSON.stringify(MEETING)}`, 'at the top')
      assert.deepEqual(await titles(), [
        MEETING,
        TOMORROW,
        ...all.filter((title) => title !== MEETING)
      ])
    })

    it('opens in the middle of the window at every size, and closes when that is wanted', async () => {
      const mouse = async (type: string, x: number, y: number): Promise<void> => {
        await app.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
      }
      /** A point beside the panel, in its lower left corner. */
      const beside = (): Promise<{ x: number; y: number }> =>
        app.evaluate(`({ x: 5, y: innerHeight - 5 })`)
      for (const [width, height] of [
        [1600, 900],
        [1120, 700],
        [1119, 700],
        [860, 700],
        [360, 560]
      ]) {
        await viewport(app, width, height)
        await settled(app)
        // Its name stands beside its picture where there is room for it.
        assert.equal(
          await app.evaluate(`${element('.conversations-toggle-label')}.checkVisibility()`),
          width >= 860,
          `the name of the button at ${width} px`
        )
        await openList()
        await app.waitFor(row(MEETING), 'the list')
        await app.waitFor(
          `document.activeElement?.matches('.conversation-panel [aria-current]')`,
          'the focus on the one on screen'
        )
        await settled(app)
        const fits = await app.evaluate(`(() => {
        const box = document.querySelector('dialog[open].conversation-panel').getBoundingClientRect()
        return {
          sideways: document.documentElement.scrollWidth > innerWidth,
          inside: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
          centred: Math.abs(box.left - (innerWidth - box.right)) <= 1 && Math.abs(box.top - (innerHeight - box.bottom)) <= 1,
          input: document.querySelector('.input-footer').getBoundingClientRect().bottom <= innerHeight + 1
        }
      })()`)
        assert.deepEqual(
          fits,
          { sideways: false, inside: true, centred: true, input: true },
          `${width} px`
        )
        await pressKey(app, 'Escape')
        await app.waitFor(`!${panel}`, 'Escape closes it')
        await app.waitFor(`document.activeElement === ${toggle}`, 'the focus is back on its button')
      }

      await openList()
      await shoot('6-panel', [
        [960, 720],
        [360, 560]
      ])
      // A press that began in it and ends beside it is no click beside it.
      await settled(app)
      const title = await app.evaluate<{ x: number; y: number }>(`(() => {
        const { left, top, height } = document.querySelector('.conversation-panel h2').getBoundingClientRect()
        return { x: left + 5, y: top + height / 2 }
      })()`)
      const { x, y } = await beside()
      await mouse('mousePressed', title.x, title.y)
      await mouse('mouseReleased', x, y)
      await new Promise((r) => setTimeout(r, 300))
      assert.equal(await app.evaluate(`!!${panel}`), true, 'a press that began in it')
      await mouse('mousePressed', x, y)
      await mouse('mouseReleased', x, y)
      await app.waitFor(`!${panel}`, 'a click beside it closes it')

      await openList()
      await click(app, row(TOMORROW), TOMORROW)
      await app.waitFor(
        `!${panel} && ${element('.chat-message')}?.innerText.includes(${JSON.stringify(TOMORROW)})`,
        'the chosen one'
      )
      await app.waitFor(`document.activeElement === ${input}`, 'ready to go on')
      await openList()
      await click(app, button(t.start, '.conversation-panel'), t.start)
      await app.waitFor(`!${panel} && !${element('.chat-message')}`, 'a new one')
      await app.waitFor(`document.activeElement === ${input}`, 'ready to type')
      await viewport(app, 1280, 800)
    })

    const now = new Date()
    const today = [now.getDate(), now.getMonth() + 1, now.getFullYear()]
      .map((part) => String(part).padStart(2, '0'))
      .join('/')
    const naming = (): number => backend.count('POST', '/api/v1/conversations/titles')

    it('sums each one up in a title, with the day on which it began', async () => {
      const [one, both] = ['Khám răng', 'Khám răng và đón con']
      backend.gemini.titleOf = (said) => (said.length > 1 ? both : one)
      await listed(row(MEETING), 'the list')
      const others = await titles()
      await startNew()
      await ask('Tạo lịch khám răng ngày mai lúc 15 giờ')
      await listed(row(one), 'its title')
      assert.equal(await app.evaluate(`${row(one)}.textContent`), `${one} - ${today}`)
      const hint = await app.evaluate<string>(`${row(one)}.title`)
      assert.match(hint, new RegExp(`^${one}\\n\\d\\d:\\d\\d ${today}$`))

      // It does not change under the eyes of the user, but as soon as they have left it.
      const asked = naming()
      await ask('Tạo lịch đón con ngày mai lúc 17 giờ')
      await new Promise((r) => setTimeout(r, 1000))
      assert.equal(naming(), asked)
      await openList()
      assert.equal(await app.evaluate(firstTitle), one)
      await startNew()
      await listed(row(both), 'what it is about by now')
      assert.equal(naming(), asked + 1)
      assert.deepEqual(
        (await titles()).slice(0, 5),
        [both, ...others.slice(0, 4)],
        'the same order'
      )
      const [named] = await stored()
      assert.equal(named.title, both)
      assert.equal(named.titledAt, named.updatedAt)
      backend.gemini.titleOf = ([first]) => first
      await shoot('7-titles', [
        [1120, 700],
        [1280, 800]
      ])
    })

    it('calls one after its event while the model cannot be asked', async () => {
      const command = 'Tạo lịch cắt tóc ngày mai lúc 10 giờ'
      backend.gemini.textStatus = 429
      await startNew()
      await ask(command)
      await listed(row('Cắt tóc'), 'the event')
      assert.equal((await stored())[0].titledAt, null)
      backend.gemini.textStatus = 200
      await ask(TOMORROW)
      await listed(row(command), 'the model, as soon as more is said')
    })

    it('belongs to the account that is signed in', async () => {
      await reopen(MEETING)
      await click(app, button(vi.header.signOut, '.app-header'), 'sign out')
      await app.waitFor(hasText(vi.app.signedOut), 'signed out')
      assert.equal(
        await app.evaluate(`!!${element('.conversations, .conversations-toggle')}`),
        false
      )
      assert.deepEqual(await bubbles(), [vi.app.signedOut])
      await click(app, button(vi.header.signInDev), 'dev sign-in')
      await app.waitFor(`${hasText(vi.app.signedInLocal)} && ${toggle}`, 'signed in again')
      await listed(row(MEETING), 'the same list')
      assert.deepEqual(await current(), [t.start])
    })

    it('calls one after its event without any model', async () => {
      await server('DELETE', '/me/llm-keys/gemini')
      await closeList()
      await click(app, button(vi.header.signOut, '.app-header'), 'sign out')
      await click(app, button(vi.header.signInDev), 'dev sign-in')
      await app.waitFor(`${hasText(vi.app.signedInLocal)} && ${toggle}`, 'signed in again')
      await listed(row(MEETING), 'the same list')
      const asked = backend.gemini.calls.length
      await ask('Tạo lịch đá bóng ngày mai lúc 18 giờ')
      await listed(row('Đá bóng'), 'the event')
      assert.equal(backend.gemini.calls.length, asked)
    })

    it('has the model on this computer name them when that one is in use', async () => {
      const title = 'Đá bóng cùng lớp'
      ollama.installed.add(DEFAULT_LOCAL_MODEL)
      ollama.answer = JSON.stringify({ titles: [{ conversation: 1, title }] })
      await backend.saveGeminiKey(email)
      const asked = backend.gemini.calls.length
      await closeList()
      const origin = await app.evaluate<number>('performance.timeOrigin')
      await app.evaluate(`(() => {
        const key = 'voice-calendar-device'
        const settings = JSON.parse(localStorage.getItem(key) ?? '{}')
        localStorage.setItem(key, JSON.stringify({ ...settings, localLlm: true }))
        location.reload()
      })()`)
      await app.waitFor(`performance.timeOrigin !== ${origin} && ${toggle}`, 'loaded again')
      // It waits until nothing else has been going on for a while.
      await listed(row(title), 'named', 40_000)
      const [{ prompt }] = ollama.chats
      assert.equal(prompt, 'Conversation 1 (Vietnamese):\n- Tạo lịch đá bóng ngày mai lúc 18 giờ')
      assert.equal(backend.gemini.calls.length, asked, 'nothing goes online')
      assert.deepEqual(
        app.logs.filter((line) => line.startsWith('[exception]')),
        []
      )
    })
  }
)
