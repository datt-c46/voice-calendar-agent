/** Run against an existing build: node_modules/.bin/tsx test/e2e/workspace-smoke.ts */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { UserSettings } from '../../src/shared/backend'
import { USER } from '../helpers/fakeBackend'
import { launchApp, type ElectronApp } from './electronApp'

const appDir = resolve(__dirname, '../..')
const archiveId = '11111111-0000-4000-8000-000000000001'
const liveId = '11111111-0000-4000-8000-000000000002'
const archiveTitle = 'Lịch họp minh họa'
const question = 'Tuần này có cuộc họp nào?'
const answer = 'Thứ năm có cuộc họp minh họa.'
const createdAt = '2026-11-19T02:00:00.000Z'
const voiceId = 'vi-smoke'
const user = { ...USER, displayName: 'Minh họa', email: 'smoke@example.test' }

interface Call {
  route: string
  body: Record<string, unknown>
}

interface Stub {
  url: string
  requests(route: string): Call[]
  unexpected: string[]
  close(): Promise<void>
}

async function startStub(): Promise<Stub> {
  const settings: UserSettings = { ...USER.settings }
  const calls: Call[] = []
  const unexpected: string[] = []
  let deleted = false
  const messages = [
    { id: '01', role: 'user', content: question, createdAt },
    { id: '02', role: 'assistant', content: answer, createdAt }
  ]
  const archivePath = `/conversations/${archiveId}`

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(Buffer.from(chunk))
    const raw = Buffer.concat(chunks).toString()
    const body: Record<string, unknown> = raw ? JSON.parse(raw) : {}
    const path = new URL(req.url ?? '/', 'http://stub').pathname
    const route = `${req.method} ${path.replace(/^\/api\/v1(?=\/)/, '')}`
    calls.push({ route, body })
    const json = (data: unknown, status = 200): void => {
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data))
    }
    if (!path.startsWith('/api/v1/')) throw new Error(`Unexpected path: ${path}`)
    if (route !== 'POST /auth/dev-login' && req.headers.authorization !== 'Bearer smoke-access') {
      throw new Error(`Missing fixture credentials: ${route}`)
    }
    switch (route) {
      case 'POST /auth/dev-login':
        assert.equal(body.email, user.email)
        return json({
          accessToken: 'smoke-access',
          refreshToken: 'smoke-refresh',
          tokenType: 'Bearer',
          expiresIn: 3600,
          refreshExpiresIn: 86400,
          user: { ...user, settings }
        })
      case 'GET /auth/status':
        return json({
          isAuthenticated: true,
          isConfigured: false,
          userEmail: user.email,
          scopes: [],
          calendarProvider: 'local',
          googleConnected: false
        })
      case 'GET /calendar/status':
        return json({ mode: 'local', connected: true, timeZone: settings.timeZone })
      case 'GET /me':
        return json({ ...user, settings })
      case 'PATCH /me/settings':
        Object.assign(settings, body)
        return json({ ...user, settings })
      case 'GET /voice/stt/status':
      case 'GET /tts/status':
        return json({ available: false, provider: null, voiceCount: 0, defaultVoiceId: null })
      case 'GET /tts/voices':
        return json({
          items: [
            { id: voiceId, name: 'Giọng minh họa', lang: 'vi-VN', isDefault: true },
            { id: 'en-smoke', name: 'English fixture', lang: 'en-US', isDefault: false }
          ],
          defaultVoiceId: voiceId
        })
      case 'GET /conversations':
        return json({
          items: deleted
            ? []
            : [{ id: archiveId, title: archiveTitle, createdAt, updatedAt: createdAt }],
          nextCursor: null
        })
      case `GET ${archivePath}/messages`:
        assert.equal(deleted, false)
        return json({ items: messages, nextCursor: null })
      case `DELETE ${archivePath}`:
        assert.equal(deleted, false)
        deleted = true
        res.writeHead(204).end()
        return
      case 'POST /agent/command':
        return json({
          success: true,
          message: `Đã nhận: ${body.text}`,
          intent: 'LIST_EVENTS',
          language: 'vi',
          conversationId: liveId,
          messageId: liveId
        })
      default:
        throw new Error(`Unexpected request: ${route}`)
    }
  }
  const server = createServer((req, res) => {
    void handle(req, res).catch((error: Error) => {
      unexpected.push(error.message)
      res.writeHead(500).end()
    })
  })
  await new Promise<void>((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    requests: (route: string) => calls.filter((call) => call.route === route),
    unexpected,
    close: () =>
      new Promise<void>((ok, fail) => {
        server.close((error) => (error ? fail(error) : ok()))
        server.closeAllConnections()
      })
  }
}

const hasText = (text: string): string =>
  `document.body?.innerText.includes(${JSON.stringify(text)})`
const element = (selector: string): string => `document.querySelector(${JSON.stringify(selector)})`
const button = (name: string, scope = 'body'): string =>
  `[...document.querySelectorAll(${JSON.stringify(scope + ' button')})].find(b =>
    (b.getAttribute('aria-label') || b.innerText.trim()) === ${JSON.stringify(name)} && b.getClientRects().length && !b.disabled)`

/** Click through Chromium's input pipeline so an obscured control cannot pass the test. */
async function click(
  app: ElectronApp,
  target: string,
  label: string,
  scroll = true
): Promise<void> {
  await app.waitFor(target, label)
  const { x, y } = await app.evaluate<{ x: number; y: number }>(`(() => {
    const el = ${target}
    if (${scroll}) el.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: 'instant'})
    const rect = el.getBoundingClientRect()
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2
    if (!el.contains(document.elementFromPoint(x, y))) throw Error(${JSON.stringify(label + ' is obscured or offscreen')})
    return { x, y }
  })()`)
  for (const type of ['mousePressed', 'mouseReleased']) {
    await app.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
  }
}

async function sendChat(app: ElectronApp, text: string): Promise<void> {
  await click(app, element('.command-input:enabled'), 'live composer', false)
  await app.evaluate("document.querySelector('.command-input').select()")
  await app.cdp('Input.insertText', { text })
  await click(app, element('.send-btn:enabled'), 'send', false)
  await app.waitFor(hasText(`Đã nhận: ${text}`), 'live reply from stub')
}

async function viewport(app: ElectronApp, width: number, height: number): Promise<void> {
  await app.cdp('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false
  })
  await app.waitFor(
    `innerWidth === ${width} && innerHeight === ${height}`,
    'requested renderer viewport'
  )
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
  await press('Đăng nhập thử')
  await app.waitFor(hasText(user.email), 'fixture account signed in')
  const history = 'Lịch sử',
    preferences = 'Cài đặt'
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
  await press(history, header)
  await app.waitFor(hasText(archiveTitle), 'history list from stub')
  await shot('02-history-list')
  await click(app, element('dialog .history-row'), archiveTitle)
  await app.waitFor(`${hasText(question)} && ${hasText(answer)}`, 'both archived messages')
  assert.equal(
    await app.evaluate(`document.querySelectorAll(
    'dialog :is(input:not([type=hidden]), textarea, [contenteditable=true], [role=textbox])').length`),
    0,
    'no composer or editable message in history detail'
  )
  await shot('03-history-detail')
  const remove = 'Xóa cuộc trò chuyện'
  const confirm = 'Xác nhận xóa'
  await press(remove, 'dialog')
  await press('Hủy', 'dialog')
  await app.waitFor(
    `!(${button(confirm, 'dialog')}) && ${hasText(answer)}`,
    'cancel preserved detail'
  )
  assert.equal(stub.requests(`DELETE /conversations/${archiveId}`).length, 0)
  await press(remove, 'dialog')
  await press(confirm, 'dialog')
  await app.waitFor(hasText('Chưa có cuộc trò chuyện nào.'), 'empty list after deletion')
  assert.equal(stub.requests(`DELETE /conversations/${archiveId}`).length, 1)
  await close()

  await viewport(app, 360, 560)
  assert.equal(
    await app.evaluate("document.querySelector('.command-input').value"),
    sample,
    'draft preserved after history'
  )
  await sendChat(app, narrowChat)
  assert.deepEqual(
    stub.requests('POST /agent/command').map(({ body }) => ({
      text: body.text,
      source: body.source,
      conversationId: body.conversationId
    })),
    [
      { text: wideChat, source: 'text', conversationId: undefined },
      { text: narrowChat, source: 'text', conversationId: liveId }
    ],
    'history did not resume the archived conversation or disturb the live thread'
  )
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
  await press(preferences, header)
  const field = (label: string): string =>
    `[...document.querySelectorAll('dialog label')].find(l => l.innerText.trim() === ${JSON.stringify(label)})?.control`
  const zone = field('Múi giờ của lịch')
  const voice = field('Giọng đọc tiếng Việt')
  const confirmation = field('Hỏi trước khi sửa hoặc xóa sự kiện')
  const newZone = 'Asia/Ho_Chi_Minh'
  await app.waitFor(
    `(${zone})?.value === 'Asia/Bangkok' && (${confirmation})?.checked`,
    'server settings'
  )
  await app.waitFor(
    `(${voice})?.querySelector('option[value="${voiceId}"]')`,
    'Vietnamese fixture voice'
  )
  assert.deepEqual(await app.evaluate(`Array.from((${voice}).options, o => o.value)`), [
    '',
    voiceId
  ])
  await click(app, zone, 'time zone')
  await app.evaluate(`(${zone}).select()`)
  await app.cdp('Input.insertText', { text: newZone })
  await app.evaluate(`(${voice}).focus()`)
  for (const type of ['keyDown', 'keyUp']) {
    await app.cdp('Input.dispatchKeyEvent', {
      type,
      key: 'ArrowDown',
      code: 'ArrowDown',
      windowsVirtualKeyCode: 40
    })
  }
  await click(app, confirmation, 'confirmation preference')
  const savedValues = `(${zone})?.value === '${newZone}' && (${voice})?.value === '${voiceId}' && (${confirmation})?.checked === false`
  await app.waitFor(savedValues, 'draft settings changed')
  assert.equal(stub.requests('PATCH /me/settings').length, 0, 'draft not saved until submit')
  await press('Lưu cài đặt', 'dialog')
  await app.waitFor(hasText('Đã lưu cài đặt.'), 'saved acknowledgement')
  assert.deepEqual(
    stub.requests('PATCH /me/settings').map((call) => call.body),
    [
      {
        timeZone: newZone,
        ttsVoiceId: voiceId,
        requireConfirmation: false,
        language: 'vi'
      }
    ]
  )
  await shot('05-settings-saved')

  const before = await app.evaluate<number>('performance.timeOrigin')
  const reads = stub.requests('GET /me').length
  await app.cdp('Page.reload', { ignoreCache: true })
  await app.waitFor(
    `performance.timeOrigin !== ${before} && ${hasText(user.email)}`,
    'new signed-in document'
  )
  assert.equal(await app.evaluate(themeApplied), true, 'applied theme survived reload')
  await press(preferences, header)
  await app.waitFor(savedValues, 'server settings restored after reload')
  assert.ok(stub.requests('GET /me').length > reads, 'reloaded preferences from HTTP')
  await close()
  await press(history, header)
  await app.waitFor(hasText('Chưa có cuộc trò chuyện nào.'), 'deleted history stays deleted')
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
