/** A voice-backend on loopback that knows one earlier conversation, for the workspace smoke test. */
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type {
  CalendarEventDTO,
  ConversationMessage,
  ConversationSummary,
  LlmKeysStatus,
  UpdateEventInput,
  UserSettings
} from '../../src/shared/backend'
import { isLlmProvider, LLM_PROVIDERS, type LlmProvider } from '../../src/shared/llmProviders'
import { USER } from '../helpers/fakeBackend'

export const archiveId = '11111111-0000-4000-8000-000000000001'
export const liveId = '11111111-0000-4000-8000-000000000002'
export const archiveTitle = 'Lịch họp minh họa'
export const question = 'Tuần này có cuộc họp nào?'
export const answer = 'Thứ năm có cuộc họp minh họa.'
const createdAt = '2026-11-19T02:00:00.000Z'
export const voiceId = 'vi-smoke'
/** Listed only to a user with a Gemini key. */
export const geminiVoice = {
  id: 'gemini-kore',
  name: 'Kore (nữ, rõ ràng)',
  lang: 'vi-VN',
  isDefault: false
}
export const user = { ...USER, displayName: 'Minh họa', email: 'smoke@example.test' }

/** A command whose answer comes with events: two were made, a third one with the same title was not. */
export const gymCommand = 'Đặt lịch tập gym 3 ngày đầu tuần'
export const gymMissing = 'Chưa tạo được:\n• Tập gym (06:00 - 07:00, Thứ Tư 06/01/2027)'
const gymEvents = ['04', '05'].map((day): CalendarEventDTO => ({
  id: `gym-${day}`,
  summary: 'Tập gym',
  start: { dateTime: `2027-01-${day}T06:00:00+07:00`, timeZone: USER.settings.timeZone },
  end: { dateTime: `2027-01-${day}T07:00:00+07:00`, timeZone: USER.settings.timeZone },
  allDay: false,
  status: 'confirmed',
  provider: 'local',
  reminders: [30]
}))
const gymAnswer = `Đã tạo 2 lịch:
• Tập gym (06:00 - 07:00, Thứ Hai 04/01/2027)
• Tập gym (06:00 - 07:00, Thứ Ba 05/01/2027)
Nhắc trước 30 phút.
${gymMissing}`

/** A command of two lines, answered with words and code. */
export const codeCommand = 'Viết hàm cộng hai số\nbằng TypeScript'
export const code = `export function add(a: number, b: number): number {
  return a + b // ${'một dòng dài hơn bề rộng của khung chat '.repeat(4).trim()}
}`
export const codeAnswer = `Đây là hàm bạn cần:

\`\`\`ts
${code}
\`\`\`

Gọi thử:

\`\`\`
add(1, 2)
\`\`\`
Bạn có muốn thêm phép trừ không?`

interface Call {
  route: string
  body: Record<string, unknown>
}

export interface Stub {
  url: string
  requests(route: string): Call[]
  unexpected: string[]
  /** The user's Google Calendar: never connected, in use, or with its permission lost. */
  google: 'off' | 'on' | 'lost'
  /** What the calendar holds, whatever time it is asked for; it is answered once `hold` is done. */
  events: CalendarEventDTO[]
  hold?: Promise<void>
  /** Commands are answered once this is done. */
  thinking?: Promise<void>
  /** Changes an event and answers with it. */
  patchEvent(id: string, patch: UpdateEventInput): CalendarEventDTO | undefined
  /** The agent's answers by command; to any other it says that it got it. */
  answers: Record<string, { message: string; intent: string; events?: CalendarEventDTO[] }>
  close(): Promise<void>
}

export async function startStub(): Promise<Stub> {
  const settings: UserSettings = { ...USER.settings }
  /** The saved keys, the one in use last. */
  const keys = new Map<LlmProvider, { keyHint: string; model: string }>()
  const keysStatus = (): LlmKeysStatus => ({
    enabled: true,
    active: [...keys.keys()].at(-1) ?? null,
    keys: LLM_PROVIDERS.map((provider) => {
      const saved = keys.get(provider)
      const models = [`${provider}-smoke`, `${provider}-smoke-large`]
      return {
        provider,
        configured: saved !== undefined,
        keyHint: saved?.keyHint ?? null,
        model: saved?.model ?? models[0],
        models
      }
    })
  })
  const calls: Call[] = []
  /** The last used one first. */
  let conversations: (ConversationSummary & { messages: ConversationMessage[] })[] = [
    {
      id: archiveId,
      title: archiveTitle,
      createdAt,
      updatedAt: createdAt,
      messages: [
        { id: '01', role: 'user', content: question, createdAt },
        { id: '02', role: 'assistant', content: answer, createdAt }
      ]
    }
  ]
  /** Keeps a command and its answer, in the conversation it names or in a new one. */
  const keep = (id: string, text: string, reply: Stub['answers'][string]): void => {
    const at = new Date().toISOString()
    const known = conversations.find((one) => one.id === id)
    const { messages, ...summary } = known ?? { id, title: text, createdAt: at, messages: [] }
    const { message, ...details } = reply
    const said: ConversationMessage[] = [
      { id: `${id}-${messages.length}`, role: 'user', content: text, createdAt: at },
      {
        id: `${id}-${messages.length + 1}`,
        role: 'assistant',
        content: message,
        success: true,
        createdAt: at,
        ...details
      }
    ]
    conversations = [
      { ...summary, updatedAt: at, messages: [...messages, ...said] },
      ...conversations.filter((one) => one !== known)
    ]
  }

  const stub: Stub = {
    url: '',
    requests: (route) => calls.filter((call) => call.route === route),
    unexpected: [],
    google: 'off',
    events: [],
    patchEvent: () => undefined,
    answers: {
      [gymCommand]: { message: gymAnswer, intent: 'CREATE_EVENT', events: gymEvents },
      [codeCommand]: { message: codeAnswer, intent: 'CHAT' }
    },
    close: () =>
      new Promise<void>((ok, fail) => {
        server.close((error) => (error ? fail(error) : ok()))
        server.closeAllConnections()
      })
  }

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
    if (path === '/health') return json({ status: 'ok' })
    if (!path.startsWith('/api/v1/')) throw new Error(`Unexpected path: ${path}`)
    if (route !== 'POST /auth/dev-login' && req.headers.authorization !== 'Bearer smoke-access') {
      throw new Error(`Missing fixture credentials: ${route}`)
    }
    const calendarProvider = stub.google === 'off' ? 'local' : 'google'
    const authStatus = {
      isAuthenticated: true,
      isConfigured: false,
      userEmail: user.email,
      scopes: [],
      calendarProvider,
      googleConnected: stub.google === 'on'
    }
    const [, changedId] = /^PATCH \/calendar\/events\/([\w.@-]+)$/.exec(route) ?? []
    if (changedId) {
      const changed = stub.patchEvent(changedId, body)
      if (!changed) throw new Error(`Unexpected change: ${route}`)
      return json(changed)
    }
    const [, conversationId] = /^\w+ \/conversations\/([\w-]+)/.exec(route) ?? []
    if (conversationId) {
      const known = conversations.find((one) => one.id === conversationId)
      if (!known) throw new Error(`Unexpected conversation: ${route}`)
      if (route === `GET /conversations/${conversationId}/messages`)
        return json({ items: known.messages, nextCursor: null })
      if (route !== `DELETE /conversations/${conversationId}`)
        throw new Error(`Unexpected request: ${route}`)
      conversations = conversations.filter((one) => one !== known)
      res.writeHead(204).end()
      return
    }
    const [, change, provider] = /^([A-Z]+) \/me\/llm-keys\/(\w+)$/.exec(route) ?? []
    if (isLlmProvider(provider)) {
      const saved = keys.get(provider)
      if (change === 'PUT') {
        const apiKey = String(body.apiKey)
        if (apiKey.startsWith('refused'))
          return json({ error: { code: 'INVALID_API_KEY', message: 'Refused' } }, 400)
        keys.delete(provider)
        keys.set(provider, { keyHint: apiKey.slice(-4), model: `${provider}-smoke` })
      } else if (change === 'PATCH' && saved) {
        if (body.active) keys.delete(provider)
        keys.set(provider, { ...saved, ...(body.model ? { model: String(body.model) } : {}) })
      } else if (change === 'DELETE') keys.delete(provider)
      else throw new Error(`Unexpected request: ${route}`)
      return json(keysStatus())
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
        return json(authStatus)
      case 'POST /auth/google/disconnect':
        stub.google = 'off'
        return json({ ...authStatus, calendarProvider: 'local', googleConnected: false })
      case 'GET /calendar/status':
        return json({
          mode: calendarProvider,
          connected: stub.google !== 'lost',
          timeZone: settings.timeZone,
          ...(stub.google === 'on' ? { userEmail: user.email } : {}),
          ...(stub.google === 'lost' ? { reauthRequired: true } : {})
        })
      case 'GET /calendar/events':
        await stub.hold
        return json({ items: stub.events })
      case 'GET /me':
        return json({ ...user, settings })
      case 'PATCH /me/settings':
        Object.assign(settings, body)
        return json({ ...user, settings })
      case 'GET /me/llm-keys':
        return json(keysStatus())
      case 'POST /me/llm-keys/anthropic/test':
        return json({ result: 'ok' })
      case 'GET /voice/stt/status':
      case 'GET /tts/status':
        return json({ available: false, provider: null, voiceCount: 0, defaultVoiceId: null })
      case 'GET /tts/voices':
        // As voice-backend does: Gemini's voices come with the user's own key, Piper's default stays the default.
        return json({
          items: [
            { id: voiceId, name: 'Giọng minh họa', lang: 'vi-VN', isDefault: true },
            { id: 'en-smoke', name: 'English fixture', lang: 'en-US', isDefault: false },
            ...(keys.has('gemini') ? [geminiVoice] : [])
          ],
          defaultVoiceId: voiceId
        })
      case 'GET /conversations':
        return json({
          items: conversations.map(({ id, title, createdAt, updatedAt }) => ({
            id,
            title,
            createdAt,
            updatedAt
          })),
          nextCursor: null
        })
      case 'POST /agent/command': {
        const text = String(body.text)
        const reply = stub.answers[text] ?? { message: `Đã nhận: ${text}`, intent: 'LIST_EVENTS' }
        const id = typeof body.conversationId === 'string' ? body.conversationId : liveId
        await stub.thinking
        keep(id, text, reply)
        return json({ success: true, ...reply, language: 'vi', conversationId: id, messageId: id })
      }
      default:
        throw new Error(`Unexpected request: ${route}`)
    }
  }
  const server = createServer((req, res) => {
    void handle(req, res).catch((error: Error) => {
      stub.unexpected.push(error.message)
      res.writeHead(500).end()
    })
  })
  await new Promise<void>((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  stub.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return stub
}
