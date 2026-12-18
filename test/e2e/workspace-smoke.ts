/** Run against an existing build: node_modules/.bin/tsx test/e2e/workspace-smoke.ts */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { CalendarEventDTO } from '../../src/shared/backend'
import type { Messages } from '../../src/shared/i18n'
import { en } from '../../src/shared/i18n/en'
import { vi } from '../../src/shared/i18n/vi'
import { zh } from '../../src/shared/i18n/zh'
import { PROVIDERS, type LlmProvider } from '../../src/shared/llmProviders'
import { smokeEditor } from './editorSmoke'
import { launchApp, type ElectronApp } from './electronApp'
import { smokeEventForm } from './eventFormSmoke'
import { button, choose, click, element, field, fill, hasText, pressKey, viewport } from './page'
import { DEFAULT_WAKE_PHRASES } from '../../src/shared/wakePhrase'
import {
  answer,
  archiveId,
  archiveTitle,
  code,
  codeAnswer,
  codeCommand,
  gymCommand,
  gymMissing,
  liveId,
  question,
  startStub,
  user,
  voiceId,
  type Stub
} from './stubBackend'

const appDir = resolve(__dirname, '../..')

async function sendChat(app: ElectronApp, text: string, reply = `Đã nhận: ${text}`): Promise<void> {
  await click(app, element('.command-input:enabled'), 'live composer', false)
  await app.evaluate("document.querySelector('.command-input').select()")
  await app.cdp('Input.insertText', { text })
  await click(app, element('.send-btn:enabled'), 'send', false)
  await app.waitFor(hasText(reply), 'live reply from stub')
}

const MINUTE = 60_000

/** An event in room 402 whose only notification, half an hour before it, is due `at`. */
const notified = (title: string, at: number): CalendarEventDTO => ({
  id: title,
  summary: title,
  location: 'Phòng 402',
  start: { dateTime: new Date(at + 30 * MINUTE).toISOString(), timeZone: 'Asia/Bangkok' },
  end: { dateTime: new Date(at + 90 * MINUTE).toISOString(), timeZone: 'Asia/Bangkok' },
  allDay: false,
  status: 'confirmed',
  provider: 'local',
  reminders: [30]
})

/** Notifications are shown when they are due, each once, also by a hidden window; a click brings it back. */
async function smokeReminders(
  app: ElectronApp,
  stub: Stub,
  signIn: () => Promise<void>
): Promise<void> {
  const now = Date.now()
  /** The turn of a minute that leaves time to sign in. */
  const turn = Math.ceil((now + 20_000) / MINUTE) * MINUTE
  const [due, next, missed] = ['Đến giờ nhắc', 'Sắp đến giờ nhắc', 'Đã lỡ giờ nhắc']
  stub.events = [
    notified(next, turn),
    notified(due, now - 10_000),
    notified(missed, now - 5 * MINUTE)
  ]
  assert.equal(await app.evaluate('Notification.permission'), 'granted')
  assert.equal(stub.requests('GET /calendar/events').length, 0, 'nothing is read while signed out')
  await signIn()
  await app.waitFor(`window.notices.length === 1`, 'the notification that is due')

  const mainWindow = 'electron.BrowserWindow.getAllWindows()[0]'
  await app.inMain(`${mainWindow}.hide()`)
  await app.waitFor('window.notices.length > 1', 'the next one, at the turn of the minute', 90_000)
  const shown = await app.evaluate<{ title: string; body: string; at: number }[]>(
    'window.notices.map(({ title, body, at }) => ({ title, body, at }))'
  )
  assert.deepEqual(
    shown.map(({ title }) => title),
    [due, next]
  )
  for (const { body } of shown)
    assert.match(body, /^Bắt đầu sau 30 phút · \d\d:\d\d, \S.* \d\d\/\d\d · Phòng 402$/)
  const late = (shown[1]?.at ?? 0) - turn
  assert.ok(late >= 0 && late < 2000, `shown ${late} ms after it was due`)

  assert.equal(await app.inMain(`${mainWindow}.isVisible()`), false)
  // The answer to the second call comes when the first one is done.
  await app.evaluate('(window.notices[1].onclick(), window.api.getAppInfo())')
  assert.equal(await app.inMain(`${mainWindow}.isVisible()`), true, 'the click shows the window')

  /** What another page in the same session may do. */
  const permissionOf = (url: string): Promise<string> =>
    app.inMain(`(async () => {
      const other = new electron.BrowserWindow({ show: false })
      await other.loadURL(${JSON.stringify(url)})
      const permission = await other.webContents.executeJavaScript('Notification.permission')
      other.destroy()
      return permission
    })()`)
  for (const other of [pathToFileURL(join(appDir, 'package.json')).href, `${stub.url}/health`])
    assert.equal(await permissionOf(other), 'denied', `${other} may not notify`)
  stub.events = []
}

/** A conversation in the list. */
const row = (title: string): string =>
  `[...document.querySelectorAll('.conversation-open')].find(x => x.querySelector('.conversation-title').innerText === ${JSON.stringify(title)})`

/**
 * The list in the panel that its button in the header opens: an earlier conversation goes on where it was left, the one
 * before it is still there, and an answer that comes after another one was opened does not show up in that.
 */
async function smokeConversations(
  app: ElectronApp,
  stub: Stub,
  shot: (name: string) => Promise<void>,
  said: { draft: string; live: string; next: string }
): Promise<void> {
  const t = vi.conversations
  const panel = element('dialog[open].conversation-panel')
  const input = element('.command-input')
  const closed = `!${element('dialog[open]')}`
  const open = async (): Promise<void> => {
    await click(app, button(vi.header.conversations, '.app-header'), 'the conversations')
    await app.waitFor(`${panel} && ${row(said.live)}`, 'the list')
  }
  const choose = async (title: string): Promise<void> => {
    await open()
    await click(app, row(title), title)
    await app.waitFor(`${closed} && !${hasText(t.loadingMessages)}`, 'the list is out of the way')
  }
  const shown = (): Promise<string[]> =>
    app.evaluate(`[...document.querySelectorAll('.message-bubble')].map(x => x.innerText)`)
  const current = `[...document.querySelectorAll('.conversations [aria-current]')].map(x => (x.querySelector('.conversation-title') ?? x).innerText)`
  const commands = (): unknown[] =>
    stub
      .requests('POST /agent/command')
      .map(({ body }) => [body.text, body.source, body.conversationId])

  await open()
  assert.deepEqual(await app.evaluate(current), [said.live])
  await app.waitFor(row(archiveTitle), 'the earlier one')
  assert.equal(
    await app.evaluate(`${row(archiveTitle)}.textContent`),
    `${archiveTitle} - 19/11/2026`,
    'its title and the day it began on'
  )
  await shot('02-conversations')
  await pressKey(app, 'Escape')
  await app.waitFor(closed, 'Escape closes the list')

  await choose(archiveTitle)
  assert.deepEqual(await shown(), [question, answer])
  assert.equal(await app.evaluate(`${input}.value`), said.draft, 'what was typed is still there')
  await app.waitFor(`document.activeElement === ${input}`, 'ready to go on')
  await shot('03-conversation')
  await viewport(app, 360, 560)
  let release = (): void => undefined
  stub.thinking = new Promise((done) => (release = done))
  await click(app, input, 'the field', false)
  await app.evaluate(`${input}.select()`)
  await app.cdp('Input.insertText', { text: said.next })
  await pressKey(app, 'Enter')
  await app.waitFor(hasText(vi.chat.working), 'the answer is awaited')
  assert.deepEqual(commands(), [
    [said.live, 'text', undefined],
    [said.next, 'text', archiveId]
  ])

  await choose(said.live)
  assert.deepEqual(await shown(), [said.live, `Đã nhận: ${said.live}`])
  const lists = stub.requests('GET /conversations').length
  release()
  stub.thinking = undefined
  for (let i = 0; i < 100 && stub.requests('GET /conversations').length === lists; i++)
    await new Promise((ok) => setTimeout(ok, 50))
  assert.deepEqual(await shown(), [said.live, `Đã nhận: ${said.live}`], 'not the late answer')
  await choose(archiveTitle)
  assert.deepEqual(await shown(), [question, answer, said.next, `Đã nhận: ${said.next}`])

  await open()
  await shot('03-conversations-360')
  const bin = button(t.remove(archiveTitle), 'dialog')
  const removal = `DELETE /conversations/${archiveId}`
  await click(app, bin, 'delete')
  await click(app, button(t.cancel, '.conversation-confirm'), 'cancel')
  await app.waitFor(`!${element('.conversation-confirm')} && ${row(archiveTitle)}`, 'kept')
  assert.equal(stub.requests(removal).length, 0)
  await click(app, bin, 'delete')
  await shot('03-conversation-delete')
  await click(app, button(t.removeConfirm, '.conversation-confirm'), 'delete for good')
  await app.waitFor(`!${row(archiveTitle)}`, 'deleted')
  assert.equal(stub.requests(removal).length, 1)
  // It was on screen: a new one takes its place.
  assert.deepEqual(await app.evaluate(current), [t.start])
  assert.deepEqual(await shown(), [])
  await pressKey(app, 'Escape')
  await choose(said.live)
}

/** The field takes several lines, and what an answer is written for can be copied. */
async function smokeAnswers(
  app: ElectronApp,
  stub: Stub,
  shot: (name: string) => Promise<void>
): Promise<void> {
  const input = element('.command-input')
  const height = (): Promise<number> => app.evaluate<number>(`${input}.clientHeight`)
  const sent = (): number => stub.requests('POST /agent/command').length
  const before = sent()
  await click(app, input, 'the field', false)
  // Enter that ends a word of an input method sends nothing. (A real one also keeps the key from the field.)
  await app.cdp('Input.imeSetComposition', { text: 'ni', selectionStart: 2, selectionEnd: 2 })
  await pressKey(app, 'Enter')
  assert.notEqual(await app.evaluate(`${input}.value`), '', 'a word is still being composed')
  assert.equal(sent(), before)
  await app.evaluate(`(${input}.select(), document.execCommand('delete'))`)
  assert.equal(await app.evaluate(`${input}.value`), '')
  const [first, second] = codeCommand.split('\n')
  await app.cdp('Input.insertText', { text: first })
  const oneLine = await height()
  await pressKey(app, 'Enter', { shift: true })
  await app.cdp('Input.insertText', { text: second })
  assert.equal(await app.evaluate(`${input}.value`), codeCommand)
  assert.ok((await height()) > oneLine, 'the field grows with its lines')
  await shot('04-chat-two-lines')

  await pressKey(app, 'Enter')
  await app.waitFor(hasText('Bạn có muốn thêm phép trừ không?'), 'the answer with code')
  assert.equal(stub.requests('POST /agent/command').at(-1)?.body.text, codeCommand)
  assert.equal(await height(), oneLine, 'one line again')
  assert.ok(await app.evaluate(`document.activeElement === ${input}`), 'ready for the next message')

  const bubble = `[...document.querySelectorAll('.message-bubble')].at(-1)`
  assert.deepEqual(
    await app.evaluate(`[...${bubble}.querySelectorAll('pre')].map(x => x.innerText)`),
    [code, 'add(1, 2)']
  )
  assert.equal(await app.evaluate(`${bubble}.innerText.includes('\`\`\`')`), false)
  const copied = async (name: string, text: string): Promise<void> => {
    await click(app, button(name, '.chat-message:last-child'), name)
    await app.waitFor(button(vi.chat.copied), `"${name}" says that it worked`)
    assert.equal(await app.inMain('electron.clipboard.readText()'), text)
    await app.waitFor(`!${button(vi.chat.copied)}`, 'the button is as before')
  }
  await copied(vi.chat.copyCode, code)
  await copied(vi.chat.copy, codeAnswer)
  for (const [width, high] of [
    [960, 720],
    [360, 560]
  ]) {
    await viewport(app, width, high)
    assert.equal(await app.evaluate('document.documentElement.scrollWidth <= innerWidth'), true)
    assert.ok(
      await app.evaluate(`(() => {
        const pre = ${bubble}.querySelector('pre')
        return pre.scrollWidth > pre.clientWidth && ${bubble}.scrollWidth <= ${bubble}.clientWidth
      })()`),
      'a long line of code scrolls in its own box'
    )
    await shot(`04-chat-code-${width}`)
  }
  await viewport(app, 960, 720)
}

/** The settings dialog: what it sends to the server, what it keeps, and whether every tab fits in every language. */
async function smokeSettings(
  app: ElectronApp,
  stub: Stub,
  shot: (name: string) => Promise<void>
): Promise<void> {
  const t = vi.settings
  const press = (name: string, scope = '.settings-panels'): Promise<void> =>
    click(app, button(name, scope), name)
  const open = async (tab: keyof typeof t.tabs, messages: Messages = vi): Promise<void> => {
    if (!(await app.evaluate(`!!${element('dialog[open]')}`)))
      await press(messages.header.settings, '.app-header')
    await press(messages.settings.tabs[tab], '.settings-tabs')
    await app.waitFor(
      `[...document.querySelectorAll('.settings-panel h3')].some(h => h.getClientRects().length && h.innerText === ${JSON.stringify(messages.settings.tabs[tab])})`,
      `the tab ${tab}`
    )
  }
  const patches = (): unknown[] => stub.requests('PATCH /me/settings').map((call) => call.body)
  const saved = async (change: unknown): Promise<void> => {
    await app.waitFor(
      `${element('.dialog-status')}.innerText === ${JSON.stringify(t.saved)}`,
      'saved acknowledgement'
    )
    assert.deepEqual(patches().at(-1), change)
  }

  // The account had no language of its own, so signing in saved the one of the app.
  await open('calendar')
  assert.deepEqual(patches(), [{ language: 'vi' }])
  const zone = field(t.calendar.timeZone)
  const confirmation = field(t.calendar.confirmation)
  const voice = field(t.speech.voice)
  // Chromium's own name for the option shown as "Ho Chi Minh".
  const newZone = 'Asia/Saigon'
  await app.waitFor(
    `${zone}?.value === 'Asia/Bangkok' && ${confirmation}?.checked`,
    'server settings'
  )
  assert.ok(await app.evaluate(hasText(t.calendar.googleUnavailable)))
  await app.evaluate(`${zone}.focus()`)
  for (const text of 'ho') await app.cdp('Input.dispatchKeyEvent', { type: 'char', text })
  await app.waitFor(
    `${zone}.selectedOptions[0].label === 'Ho Chi Minh (GMT+07:00)'`,
    'time zone picked by typing its city'
  )
  await saved({ timeZone: newZone })
  await click(app, confirmation, 'confirmation preference')
  await app.waitFor(`${confirmation}.checked === false`, 'confirmation off')
  await saved({ requireConfirmation: false })
  await open('speech')
  await app.waitFor(`${voice}?.querySelector('option[value="${voiceId}"]')`, 'Vietnamese voice')
  assert.deepEqual(await app.evaluate(`Array.from(${voice}.options, o => o.value)`), ['', voiceId])
  await app.evaluate(`${voice}.focus()`)
  await pressKey(app, 'ArrowDown')
  await app.waitFor(`${voice}.value === '${voiceId}'`, 'voice picked with the keyboard')
  await saved({ ttsVoiceId: voiceId })
  await shot('05-settings-saved')

  stub.google = 'on'
  const theme = await app.evaluate<string>('document.documentElement.dataset.theme')
  const before = await app.evaluate<number>('performance.timeOrigin')
  const reads = stub.requests('GET /me').length
  await app.cdp('Page.reload', { ignoreCache: true })
  await app.waitFor(
    `performance.timeOrigin !== ${before} && ${hasText(user.email)}`,
    'new signed-in document'
  )
  assert.equal(
    await app.evaluate('document.documentElement.dataset.theme'),
    theme,
    'applied theme survived reload'
  )
  await open('speech')
  await app.waitFor(`${voice}?.value === '${voiceId}'`, 'the voice from the server')
  await open('calendar')
  await app.waitFor(
    `${zone}?.value === '${newZone}' && ${confirmation}?.checked === false`,
    'server settings restored after reload'
  )
  assert.ok(stub.requests('GET /me').length > reads, 'reloaded preferences from HTTP')

  await app.waitFor(hasText(t.calendar.googleOn(user.email)), 'Google Calendar in use')
  await press(t.calendar.disconnect)
  await press(t.cancel, '.settings-confirm')
  assert.equal(stub.requests('POST /auth/google/disconnect').length, 0)
  await press(t.calendar.disconnect)
  await press(t.calendar.disconnect, '.settings-confirm')
  await app.waitFor(hasText(t.calendar.googleUnavailable), 'Google disconnected')
  stub.google = 'lost'
  await choose(app, zone, 'Asia/Tokyo') // a new time zone also asks for the state of the calendar
  await app.waitFor(
    `${hasText(t.calendar.googleLost)} && ${button(t.calendar.reconnect)}`,
    'Google can be connected again'
  )
  await shot('05-settings-google-lost')
  stub.google = 'off'

  await open('ai')
  const key = (provider: LlmProvider): string => field(t.ai.key(PROVIDERS[provider].name))
  const provider = field(t.ai.provider)
  const on = (model: string, last: string): string =>
    `${hasText(t.ai.active(model))} && ${hasText(t.ai.savedKey(last))}`
  await app.waitFor(hasText(t.ai.inactive), 'no key, AI off')
  await shot('06-settings-no-key')
  await fill(app, key('gemini'), 'refused-key-0000000000')
  await press(t.ai.saveKey)
  await app.waitFor(hasText(vi.errors.INVALID_API_KEY), 'refused key explained')
  const voiceReads = stub.requests('GET /tts/voices').length
  await fill(app, key('gemini'), 'accepted-key-000009876')
  await press(t.ai.saveKey)
  await app.waitFor(`${hasText(t.ai.keySaved)} && ${on('gemini-smoke', '9876')}`, 'saved, AI on')
  assert.equal(await app.evaluate(`${key('gemini')}.value`), '', 'the key is not kept on screen')
  assert.equal(
    await app.evaluate(`document.documentElement.outerHTML.includes('accepted-key')`),
    false
  )
  assert.ok(stub.requests('GET /tts/voices').length > voiceReads, 'voices depend on the key')

  // With an online model, the app says what else it can be asked.
  await press(vi.app.close, 'dialog')
  await app.waitFor(
    `${element('.command-input')}.placeholder === ${JSON.stringify(vi.input.llmPlaceholder)} &&
      ${button(vi.samples.llmItems[2], '.suggestions-container')}`,
    'samples for an online model'
  )
  await shot('06-chat-with-llm')
  await open('ai')

  // The key of another provider is recognized; each provider keeps its own key and model.
  await fill(app, key('gemini'), 'sk-ant-accepted-000005432')
  await app.waitFor(
    `${provider}.value === 'anthropic' && ${key('anthropic')}?.value && ${hasText(t.ai.recognized('Anthropic'))}`,
    'recognized'
  )
  assert.ok(await app.evaluate(hasText(t.ai.switchTo('Gemini', 'Anthropic'))))
  await press(t.ai.saveKey)
  await app.waitFor(on('anthropic-smoke', '5432'), 'Anthropic in use')
  await choose(app, field(t.ai.model), 'anthropic-smoke-large')
  await app.waitFor(on('anthropic-smoke-large', '5432'), 'another model')
  await choose(app, provider, 'gemini')
  await app.waitFor(on('gemini-smoke', '9876'), 'Gemini in use again')
  await choose(app, provider, 'openai')
  await app.waitFor(hasText(t.ai.switchTo('Gemini', 'OpenAI')), 'no key of OpenAI')
  assert.ok(await app.evaluate(`${key('openai')} && !${button(t.ai.testRun)}`))
  await choose(app, provider, 'anthropic')
  await app.waitFor(on('anthropic-smoke-large', '5432'), 'Anthropic with its model')
  assert.deepEqual(
    ['anthropic', 'gemini', 'openai'].map((id) =>
      stub.requests(`PATCH /me/llm-keys/${id}`).map((call) => call.body)
    ),
    [[{ model: 'anthropic-smoke-large' }, { active: true }], [{ active: true }], []]
  )
  await press(t.ai.testRun)
  await app.waitFor(hasText(t.ai.results.ok), 'the saved key works')
  await shot('06-settings-key')

  const phrase = (messages: Messages): string => field(messages.settings.microphone.wakePhrase)
  await open('microphone')
  await fill(app, phrase(vi), 'Trợ lý')
  await press(t.microphone.wakePhraseSave)
  await app.waitFor(hasText(t.microphone.wakePhraseProblems['too-short']), 'short phrase refused')
  await fill(app, phrase(vi), 'Trợ lý ơi')
  await press(t.microphone.wakePhraseSave)
  await app.waitFor(button(t.microphone.wakePhraseReset), 'own phrase saved')

  /** Everything in the dialog stays inside it, and no button cuts its text. */
  const tooWide = `(() => {
    const panels = document.querySelector('.settings-panels')
    const { left, right } = panels.getBoundingClientRect()
    const out = [...panels.querySelectorAll('*')].filter(el => {
      const box = el.getBoundingClientRect()
      if (!box.width || el.matches('.settings-feedback, option, optgroup')) return false
      return box.left < left - 1 || box.right > right + 1 || (el.matches('button') && el.scrollWidth > el.clientWidth + 1)
    })
    return out.map(el => el.outerHTML.slice(0, 90)).concat(
      document.documentElement.scrollWidth > innerWidth ? ['the page scrolls sideways'] : [],
      panels.scrollWidth > panels.clientWidth ? ['the tab scrolls sideways'] : []
    )
  })()`
  /** What the tab on screen says about earlier actions. */
  const results = `[...document.querySelectorAll('.settings-panels :is([role=status], [role=alert])')]
    .filter(el => el.getClientRects().length && el.innerText.trim()).map(el => el.innerText)`
  await open('ai')
  assert.deepEqual(await app.evaluate(results), [t.ai.results.ok])
  const tabs = Object.keys(t.tabs) as (keyof typeof t.tabs)[]
  let shown: Messages = vi
  for (const [lang, messages, expectedPhrase] of [
    ['en', en, DEFAULT_WAKE_PHRASES.en],
    ['zh', zh, '你好日历'],
    ['vi', vi, 'Trợ lý ơi']
  ] as const) {
    await open('general', shown)
    await choose(app, field(shown.settings.general.language), lang)
    await app.waitFor(`document.documentElement.lang === '${lang}'`, `the app in ${lang}`)
    await open('microphone', messages)
    assert.equal(await app.evaluate(`${phrase(messages)}.value`), expectedPhrase)
    for (const [width, height] of [
      [360, 560],
      [960, 720]
    ]) {
      await viewport(app, width, height)
      for (const tab of tabs) {
        await open(tab, messages)
        assert.deepEqual(await app.evaluate(tooWide), [], `${lang} ${tab} in ${width} px`)
        assert.deepEqual(await app.evaluate(results), [], `results in the old language: ${tab}`)
        await shot(`07-settings-${lang}-${width}-${tab}`)
      }
    }
    shown = messages
  }
  assert.deepEqual(
    patches().slice(-3),
    // The saved voice speaks only Vietnamese, so it goes back to the default with the first change.
    [{ language: 'en', ttsVoiceId: null }, { language: 'zh' }, { language: 'vi' }]
  )

  await open('ai')
  const remove = async (): Promise<void> => {
    await press(t.ai.removeKey)
    await press(t.ai.removeKey, '.settings-confirm')
  }
  await remove()
  await app.waitFor(
    `${hasText(t.ai.keyRemoved)} && ${hasText(t.ai.switchTo('Gemini', 'Anthropic'))}`,
    'key removed, the other one takes over'
  )
  await choose(app, provider, 'gemini')
  await app.waitFor(on('gemini-smoke', '9876'), 'Gemini in use')
  await remove()
  await app.waitFor(`${hasText(t.ai.keyRemoved)} && ${hasText(t.ai.inactive)}`, 'AI off')
}

async function smoke(app: ElectronApp, stub: Stub, shots: string): Promise<void> {
  const shot = async (name: string): Promise<void> => {
    const path = join(shots, name + '.png')
    await app.screenshot(path)
    console.log(path)
  }
  const press = (name: string, scope = 'body'): Promise<void> =>
    click(app, button(name, scope), name)
  const close = async (): Promise<void> => {
    await press('Đóng bảng', 'dialog[open]')
    await app.waitFor('!document.querySelector("dialog[open]")', 'workspace closed')
  }
  const built = pathToFileURL(join(appDir, 'out', 'renderer', 'index.html')).href
  await app.waitFor(`location.href === ${JSON.stringify(built)}`, 'bundled Electron renderer')
  await viewport(app, 960, 720)
  await app.waitFor(button('Đăng nhập thử'), 'signed-out fixture profile')
  await shot('00-signed-out')
  await smokeReminders(app, stub, async () => {
    await press('Đăng nhập thử')
    await app.waitFor(hasText(user.email), 'fixture account signed in')
  })
  const header = '.app-header'
  const wideChat = 'Xem lịch hôm nay'
  const narrowChat = 'Xem lịch ngày mai'
  await sendChat(app, wideChat)
  await shot('01-live-chat')

  const sample = 'Ngày mai tôi có lịch gì?'
  await press(sample, '.suggestions-container')
  await app.waitFor(
    `document.activeElement.matches('.command-input') && document.activeElement.value === ${JSON.stringify(sample)}`,
    'sample fills and focuses draft'
  )
  assert.equal(
    stub.requests('POST /agent/command').length,
    1,
    'choosing a sample must not execute it'
  )
  await smokeConversations(app, stub, shot, { draft: sample, live: wideChat, next: narrowChat })
  assert.equal(
    await app.evaluate('document.documentElement.scrollWidth <= innerWidth'),
    true,
    'no horizontal scroll at minimum viewport'
  )
  await shot('04-chat-360x560')

  const theme = await app.evaluate<string>('document.documentElement.dataset.theme')
  assert.ok(theme === 'light' || theme === 'dark')
  const nextTheme = theme === 'light' ? 'dark' : 'light'
  await press(
    nextTheme === 'dark' ? 'Chuyển sang giao diện tối' : 'Chuyển sang giao diện sáng',
    header
  )
  const themeApplied = `document.documentElement.dataset.theme === '${nextTheme}'`
  await app.waitFor(themeApplied, 'theme changed')

  await viewport(app, 960, 720)
  await sendChat(app, gymCommand, 'Đã tạo 2 lịch:')
  assert.equal(stub.requests('POST /agent/command').at(-1)?.body.conversationId, liveId)
  const bubble = `[...document.querySelectorAll('.message-bubble')].at(-1)`
  assert.equal(await app.evaluate(`${bubble}.querySelectorAll('.event-card').length`), 2)
  const reply = await app.evaluate<string>(`${bubble}.innerText`)
  assert.ok(reply.startsWith('Đã tạo 2 lịch:'))
  assert.ok(reply.endsWith(`Nhắc trước 30 phút.\n${gymMissing}`), 'the rest is below the cards')
  assert.equal(reply.split('•').length, 2, 'an event with a card has no line')
  await shot('04-chat-events')

  await smokeAnswers(app, stub, shot)
  await smokeEditor(app, stub, shot)
  await smokeSettings(app, stub, shot)
  await close()
  await smokeEventForm(app, stub, shot)
  await press(vi.header.conversations, header)
  await app.waitFor(row(wideChat), 'the conversation of all this')
  assert.equal(await app.evaluate(`!!${row(archiveTitle)}`), false, 'a deleted one stays deleted')
  assert.deepEqual(stub.unexpected, [])
  assert.deepEqual(
    app.logs.filter((line) => line.startsWith('[exception]')),
    []
  )
}

async function main(): Promise<void> {
  const shots = await mkdtemp(join(tmpdir(), 'workspace-smoke-shots-'))
  const profile = await mkdtemp(join(tmpdir(), 'workspace-smoke-profile-'))
  const stub = await startStub()
  let app: ElectronApp | undefined
  try {
    app = await launchApp({
      appDir,
      configHome: profile,
      env: {
        ELECTRON_RENDERER_URL: '',
        VOICE_BACKEND_DEV_EMAIL: user.email,
        VOICE_BACKEND_URL: stub.url
      }
    })
    await smoke(app, stub, shots)
    console.log('PASS: built Electron workspace with loopback HTTP fixture')
  } catch (error) {
    if (app) {
      const file = join(shots, 'failure.png')
      await app
        .screenshot(file)
        .then(() => console.error(file))
        .catch(() => {})
    }
    throw error
  } finally {
    try {
      await app?.close()
    } finally {
      await stub.close()
      await rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 })
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
