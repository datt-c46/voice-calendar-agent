import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, it } from 'node:test'
import type {
  AgentCommandInput,
  AgentCommandResponse,
  ChatLine,
  LlmKeysStatus,
  TokenResponse,
  TtsFallback
} from '../src/shared/backend'
import { parseIpcError } from '../src/shared/errors'
import { setLang } from '../src/shared/i18n'
import { en } from '../src/shared/i18n/en'
import type { LocalLlmStatusDTO } from '../src/shared/ipc'
import type { BackendApi } from '../src/main/backend/api'
import { BackendClient } from '../src/main/backend/backend-client'
import { resolveBackendConfig } from '../src/main/backend/config'
import {
  createIpcHandlers,
  ipcError,
  type Desktop,
  type IpcHandlers
} from '../src/main/backend/handlers'
import { ApiError } from '../src/main/backend/http'
import { LoginError } from '../src/main/backend/login'
import { MemorySessionStore } from '../src/main/backend/session-store'
import type { LocalAnswer, LocalLlm } from '../src/main/llm/localLlm'
import { DEFAULT_LOCAL_MODEL, localModelName, type LocalHardware } from '../src/shared/localModels'
import type { LocalSpeech } from '../src/main/speech/localSpeech'
import { USER } from './helpers/fakeBackend'

const CONVERSATION = '22222222-2222-4222-8222-222222222222'
const HARDWARE: LocalHardware = {
  platform: 'linux',
  arch: 'x64',
  totalRamBytes: 16 * 2 ** 30,
  cpuThreads: 8,
  gpu: { vendor: 'nvidia', name: 'GeForce RTX 3060', memoryBytes: 12 * 2 ** 30, unified: false },
  freeDiskBytes: 100e9,
  mustDownloadOllama: false
}
const MODEL = DEFAULT_LOCAL_MODEL
const LOCAL_LLM: LocalLlmStatusDTO = {
  id: MODEL,
  state: 'not-installed',
  model: 'Test',
  bytes: 1
}
const NO_KEYS: LlmKeysStatus = { enabled: true, active: null, keys: [] }
const LLM_REQUEST = { system: 'Answer in JSON.', prompt: 'p', jsonSchema: { type: 'object' } }
const CHAT: { messages: ChatLine[] } = {
  messages: [
    { role: 'system', content: 'You are an assistant.' },
    { role: 'user', content: 'Kể chuyện cười' }
  ]
}

function tokens(n = 1): TokenResponse {
  return {
    accessToken: `a${n}`,
    tokenType: 'Bearer',
    expiresIn: 900,
    refreshToken: `r${n}`,
    refreshExpiresIn: 3600,
    user: USER
  }
}

/** Stub of the typed endpoints; each test overrides what it needs. */
function stubApi(calls: string[]): BackendApi {
  const reply = (text: string): AgentCommandResponse => ({
    success: true,
    message: text,
    speech: text,
    intent: 'UNKNOWN' as const,
    language: 'vi' as const,
    conversationId: CONVERSATION,
    messageId: 'm1'
  })
  return {
    history: {
      list: async (cursor) => {
        calls.push('history.list:' + (cursor ?? ''))
        return { items: [], nextCursor: null }
      },
      messages: async (id, cursor) => {
        calls.push(`history.messages:${id}:${cursor ?? ''}`)
        return { items: [], nextCursor: null }
      },
      remove: async (id) => {
        calls.push('history.remove:' + id)
      },
      removeAll: async () => {
        calls.push('history.removeAll')
      },
      titlesPrompt: async (ids) => {
        calls.push(`history.titlesPrompt:${ids.join()}`)
        return { request: LLM_REQUEST }
      },
      titles: async (ids, deviceAnswer) => {
        calls.push(`history.titles:${ids.join()}:${JSON.stringify(deviceAnswer)}`)
        return { items: ids.map((id) => ({ id, title: 'Họp nhóm', titledAt: null })) }
      }
    },
    auth: {
      status: async () => {
        calls.push('auth.status')
        return {
          isAuthenticated: true,
          isConfigured: true,
          userEmail: 'g@gmail.com',
          scopes: ['openid'],
          calendarProvider: 'google',
          googleConnected: true
        }
      },
      disconnectGoogle: async () => {
        calls.push('auth.disconnectGoogle')
        throw new ApiError(500, 'INTERNAL', 'x')
      },
      logoutAll: async () => {
        calls.push('auth.logoutAll')
      },
      devLogin: async (email: string) => {
        calls.push(`auth.devLogin:${email}`)
        return tokens(2)
      }
    },
    me: {
      get: async () => USER,
      updateSettings: async (patch) => {
        calls.push(`me.updateSettings:${JSON.stringify(patch)}`)
        return USER
      },
      llmKeys: async () => {
        calls.push('me.llmKeys')
        return NO_KEYS
      },
      saveLlmKey: async (provider, apiKey) => {
        calls.push(`me.saveLlmKey:${provider}:${apiKey}`)
        return { ...NO_KEYS, active: provider }
      },
      changeLlmKey: async (provider, change) => {
        calls.push(`me.changeLlmKey:${provider}:${JSON.stringify(change)}`)
        return { ...NO_KEYS, active: provider }
      },
      removeLlmKey: async (provider) => {
        calls.push(`me.removeLlmKey:${provider}`)
        return NO_KEYS
      },
      testLlmKey: async (provider) => {
        calls.push(`me.testLlmKey:${provider}`)
        return { result: 'quota' }
      },
      exportData: async () => {
        calls.push('me.exportData')
        return { user: { email: USER.email }, events: [{ summary: 'Họp nhóm' }] }
      },
      remove: async () => {
        calls.push('me.remove')
      }
    },
    feedback: {
      send: async (input) => {
        calls.push(`feedback.send:${JSON.stringify(input)}`)
        return { id: 'f1' }
      }
    },
    agent: {
      devicePrompt: async (input) => {
        calls.push(`agent.devicePrompt:${JSON.stringify(input)}`)
        return input.text === 'Cảm ơn' ? { request: null } : { request: LLM_REQUEST, chat: CHAT }
      },
      command: async (input: AgentCommandInput) => {
        calls.push(`agent.command:${JSON.stringify(input)}`)
        return reply(input.text)
      },
      confirm: async (id: string) => {
        calls.push(`agent.confirm:${id}`)
        return reply('ok')
      },
      reject: async (id: string) => {
        calls.push(`agent.reject:${id}`)
        return reply('ok')
      }
    },
    calendar: {
      status: async () => ({ mode: 'local', connected: true, timeZone: 'Asia/Bangkok' }),
      list: async (q) => {
        calls.push(`calendar.list:${JSON.stringify(q)}`)
        return { items: [] }
      },
      update: async (id, patch) => {
        calls.push(`calendar.update:${id}:${JSON.stringify(patch)}`)
        return {
          id,
          summary: patch.summary ?? 'Họp nhóm',
          start: { dateTime: '2026-12-16T10:00:00+07:00', timeZone: 'Asia/Bangkok' },
          end: { dateTime: '2026-12-16T11:00:00+07:00', timeZone: 'Asia/Bangkok' },
          allDay: false,
          status: 'confirmed',
          provider: 'local'
        }
      }
    },
    voice: {
      transcribe: async (p) => {
        calls.push(
          `voice.transcribe:${JSON.stringify({ ...p, audioBase64: p.audioBase64.length })}`
        )
        return {
          text: 'xin chào',
          language: 'vi',
          provider: 'gemini',
          latencyMs: 321,
          audioDurationMs: 900
        }
      },
      sttStatus: async () => ({ provider: 'gemini', available: true })
    },
    tts: {
      synthesize: async (p) => {
        calls.push(`tts.synthesize:${JSON.stringify(p)}`)
        return {
          audioBase64: 'UklGRg==',
          mimeType: 'audio/wav',
          sampleRate: 16000,
          durationMs: 500,
          voiceId: 'vi_VN-vivos-x_low',
          provider: 'piper'
        }
      },
      voices: async () => {
        calls.push('tts.voices')
        return {
          items: [{ id: 'vi_VN-vivos-x_low', name: 'VIVOS', lang: 'vi_VN', isDefault: true }],
          defaultVoiceId: 'vi_VN-vivos-x_low'
        }
      },
      status: async () => ({
        provider: 'piper',
        available: true,
        voiceCount: 1,
        defaultVoiceId: 'vi_VN-vivos-x_low'
      })
    }
  }
}

describe('IPC handlers', () => {
  let calls: string[]
  /** How often the model on this computer had to stop what can wait. */
  let timesGivenWay: number
  let api: BackendApi
  let client: BackendClient
  let handlers: IpcHandlers
  let googleSignIn: (signal: AbortSignal) => Promise<TokenResponse>
  const logoutFetch: typeof fetch = async () => new Response(null, { status: 204 })

  let localSpeechInstalled = true
  let localAnswer: LocalAnswer
  /** What the model on this computer has to say. */
  let localWords: string | null
  /** What was handed to the save dialog; `saves` is the user's answer to it. */
  let files: { name: string; content: string }[]
  let saves: boolean
  const desktop: Desktop = {
    info: { version: '1.2.3', windowControls: true },
    system: 'linux 7.0.0 x64',
    applyWindowSettings: (settings) => {
      calls.push(`desktop.window:${JSON.stringify(settings)}`)
      return { shortcutActive: settings.shortcut !== null }
    },
    showWindow: () => void calls.push('desktop.show'),
    saveFile: async (name, content) => {
      files.push({ name, content })
      return saves
    }
  }

  const make = (env: Record<string, string> = {}): void => {
    handlers = createIpcHandlers({
      client,
      api,
      desktop,
      localSpeech: {
        isAvailable: () => localSpeechInstalled,
        warmUp: async () => void calls.push('local.warmUp'),
        listen: async (samples) => {
          calls.push(`local.listen:${samples.length}`)
          return { wake: true, command: true, text: 'Mai có lịch gì', startSample: 8 }
        },
        use: (language, phrase) => void calls.push(`local.use:${language}:${phrase}`),
        check: async (language, phrase) => {
          calls.push(`local.check:${language}:${phrase}`)
          return phrase === 'Alo' ? 'too-short' : null
        }
      } satisfies LocalSpeech,
      localLlm: {
        status: async () => [LOCAL_LLM],
        download: async (id) => [{ ...LOCAL_LLM, id, state: 'downloading', percent: 0 }],
        cancelDownload: async (id) => (calls.push(`llm.cancelDownload:${id}`), [LOCAL_LLM]),
        remove: async (id) => (calls.push(`llm.remove:${id}`), [LOCAL_LLM]),
        ask: async (model, request, { yields = false } = {}) => {
          assert.equal(model, MODEL)
          assert.deepEqual(request, LLM_REQUEST)
          calls.push(yields ? 'llm.ask:yields' : 'llm.ask')
          return localAnswer
        },
        talk: async (model, messages) => {
          assert.equal(model, MODEL)
          assert.deepEqual(messages, CHAT.messages)
          calls.push('llm.talk')
          return localWords
        },
        test: async (model, question) => {
          calls.push(`llm.test:${model}:${question}`)
          return { ok: true, reply: 'Chào bạn', milliseconds: 900 }
        },
        giveWay: () => void timesGivenWay++,
        keepReady: async (wanted) => void calls.push(`llm.keepReady:${wanted}`)
      } satisfies LocalLlm,
      hardware: {
        check: async () => (calls.push('hardware.check'), HARDWARE)
      },
      config: resolveBackendConfig({ VOICE_BACKEND_URL: 'http://backend.test:4000/', ...env }),
      signInWithGoogle: (signal) => googleSignIn(signal)
    })
  }

  beforeEach(async () => {
    calls = []
    timesGivenWay = 0
    files = []
    saves = true
    localAnswer = { installed: true, answer: { intent: 'CHAT' } }
    localWords = 'Chào bạn'
    api = stubApi(calls)
    client = new BackendClient({
      apiUrl: 'http://backend.test/api/v1',
      store: new MemorySessionStore(),
      fetch: logoutFetch
    })
    await client.signIn(tokens())
    googleSignIn = async () => tokens(3)
    make()
  })

  describe('the language model on this computer', () => {
    const ask = async (text: string, more: Record<string, unknown> = {}): Promise<string[]> => {
      await handlers.executeCommand({ text, localModel: MODEL, ...more })
      return calls
    }
    const deviceModel = localModelName(MODEL)
    const prompted = (text: string): string =>
      `agent.devicePrompt:${JSON.stringify({ text, deviceModel })}`
    const command = (input: Record<string, unknown>): string =>
      `agent.command:${JSON.stringify(input)}`

    it('tells what the message is, then says what it has to say, and both go with the command', async () => {
      assert.deepEqual(await ask('Kể chuyện cười'), [
        prompted('Kể chuyện cười'),
        'llm.ask',
        'llm.talk',
        command({
          text: 'Kể chuyện cười',
          source: 'text',
          deviceAnswer: { intent: 'CHAT', reply: 'Chào bạn' },
          deviceModel
        })
      ])
    })

    it('is asked once for a command, and sent without words when it has none', async () => {
      const answer = { intent: 'CREATE_EVENT', summary: 'Họp' }
      localAnswer = { installed: true, answer }
      assert.deepEqual((await ask('Mai họp nhé')).splice(0), [
        prompted('Mai họp nhé'),
        'llm.ask',
        command({ text: 'Mai họp nhé', source: 'text', deviceAnswer: answer, deviceModel })
      ])
      localAnswer = { installed: true, answer: { intent: 'CHAT' } }
      localWords = null
      assert.equal(
        (await ask('Kể chuyện cười')).at(-1),
        command({
          text: 'Kể chuyện cười',
          source: 'text',
          deviceAnswer: { intent: 'CHAT' },
          deviceModel
        })
      )
    })

    it('can be tried out', async () => {
      assert.deepEqual(await handlers.testLocalLlm(MODEL), {
        ok: true,
        reply: 'Chào bạn',
        milliseconds: 900
      })
      assert.match(calls.at(-1) ?? '', /^llm\.test:qwen3\.5:4b:.+/)
    })

    it('is left alone when it is off, not needed, or a button was clicked', async () => {
      await handlers.executeCommand({ text: 'Kể chuyện cười', localModel: 'someone-elses:1b' })
      assert.deepEqual(calls.splice(0), [command({ text: 'Kể chuyện cười', source: 'text' })])
      assert.deepEqual((await ask('Cảm ơn')).splice(0), [
        prompted('Cảm ơn'),
        command({ text: 'Cảm ơn', source: 'text', deviceAnswer: null, deviceModel })
      ])
      const choice = 'abcdefabcdef-1'
      assert.deepEqual(await ask('Số 1', { choice }), [
        command({ text: 'Số 1', source: 'text', choice })
      ])
    })

    it('that fails never makes the message go to Gemini', async () => {
      localAnswer = { installed: true, answer: null }
      assert.deepEqual((await ask('Kể chuyện cười')).splice(0).at(-1), refused)
      api.agent.devicePrompt = async () => {
        throw new ApiError(404, 'NOT_FOUND', 'an older server')
      }
      assert.deepEqual((await ask('Kể chuyện cười')).at(-1), refused)
    })
    const refused = command({
      text: 'Kể chuyện cười',
      source: 'text',
      deviceAnswer: null,
      deviceModel
    })

    it('that is not there yet changes nothing', async () => {
      localAnswer = { installed: false }
      assert.equal(
        (await ask('Kể chuyện cười')).at(-1),
        command({ text: 'Kể chuyện cười', source: 'text' })
      )
    })

    it('is kept ready or let go as the window says, and only one of the list', async () => {
      calls.length = 0
      await handlers.keepLocalLlmReady(MODEL)
      await handlers.keepLocalLlmReady(null)
      await handlers.keepLocalLlmReady('someone-elses:1b')
      assert.deepEqual(calls, [
        `llm.keepReady:${MODEL}`,
        'llm.keepReady:null',
        'llm.keepReady:null'
      ])
    })

    it('tells what this computer has for it, signed in or not, from the one check', async () => {
      calls.length = 0
      assert.deepEqual(await handlers.getLocalLlmHardware(), HARDWARE)
      await client.signOut()
      assert.deepEqual(await handlers.getLocalLlmHardware(), HARDWARE)
      assert.deepEqual(calls, ['hardware.check', 'hardware.check'])
    })

    it('can be downloaded without being signed in', async () => {
      await client.signOut()
      assert.deepEqual(await handlers.getLocalLlms(), [LOCAL_LLM])
      const [status] = await handlers.downloadLocalLlm('gemma3:4b')
      assert.deepEqual([status.id, status.state], ['gemma3:4b', 'downloading'])
      await handlers.cancelLocalLlmDownload(MODEL)
      await handlers.removeLocalLlm(MODEL)
      assert.deepEqual(calls.splice(0), [`llm.cancelDownload:${MODEL}`, `llm.remove:${MODEL}`])
    })

    it('is one of the list: no other model of Ollama is downloaded, asked or deleted', async () => {
      for (const id of [undefined, true, 'someone-elses:1b', { id: MODEL }])
        for (const act of [
          handlers.downloadLocalLlm,
          handlers.cancelLocalLlmDownload,
          handlers.removeLocalLlm,
          handlers.testLocalLlm
        ])
          await assert.rejects(act(id), /VALIDATION_ERROR/)
      assert.deepEqual(calls, [])
    })
  })

  describe('executeCommand', () => {
    it('forwards text, source and a valid conversation id', async () => {
      const res = await handlers.executeCommand({
        text: '  Xóa họp  ',
        conversationId: CONVERSATION,
        source: 'voice'
      })
      assert.equal(res.success, true)
      assert.equal(res.conversationId, CONVERSATION)
      assert.deepEqual(calls, [
        `agent.command:${JSON.stringify({ text: 'Xóa họp', source: 'voice', conversationId: CONVERSATION })}`
      ])
    })

    it('forwards a well-formed answer button id and drops anything else', async () => {
      await handlers.executeCommand({
        text: 'Số 2',
        conversationId: CONVERSATION,
        choice: '0123456789ab-2'
      })
      await handlers.executeCommand({ text: 'Hủy', choice: '0123456789ab-cancel' })
      await handlers.executeCommand({ text: 'x', choice: '../../etc' })
      await handlers.executeCommand({ text: 'y', choice: 42 })
      await handlers.executeCommand({
        text: 'z',
        choice: ['0123456789ab-1', '0123456789ab-3', '0123456789ab-1']
      })
      await handlers.executeCommand({ text: 'w', choice: ['0123456789ab-1', 'bad'] })
      assert.deepEqual(calls, [
        `agent.command:${JSON.stringify({ text: 'Số 2', source: 'text', conversationId: CONVERSATION, choice: '0123456789ab-2' })}`,
        `agent.command:${JSON.stringify({ text: 'Hủy', source: 'text', choice: '0123456789ab-cancel' })}`,
        `agent.command:${JSON.stringify({ text: 'x', source: 'text' })}`,
        `agent.command:${JSON.stringify({ text: 'y', source: 'text' })}`,
        `agent.command:${JSON.stringify({ text: 'z', source: 'text', choice: ['0123456789ab-1', '0123456789ab-3'] })}`,
        `agent.command:${JSON.stringify({ text: 'w', source: 'text' })}`
      ])
    })

    it('drops a malformed conversation id instead of failing', async () => {
      await handlers.executeCommand({ text: 'hi', conversationId: '../../etc' })
      assert.deepEqual(calls, [`agent.command:${JSON.stringify({ text: 'hi', source: 'text' })}`])
    })

    it('validates input without calling the backend', async () => {
      for (const bad of [undefined, 'text', { text: 42 }, { text: '   ' }]) {
        const res = await handlers.executeCommand(bad)
        assert.equal(res.success, false)
        assert.equal(res.error?.code, 'VALIDATION_ERROR')
      }
      const long = await handlers.executeCommand({ text: 'a'.repeat(8001) })
      assert.equal(long.error?.code, 'PAYLOAD_TOO_LARGE')
      assert.deepEqual(calls, [])
    })

    it('passes on a pasted text of some pages with its lines', async () => {
      const text = `Tóm tắt email này:\n\n${'Chào anh,\nem gửi báo cáo.\n'.repeat(300)}`.trim()
      assert.ok(text.length > 7000 && text.length < 8000)
      await handlers.executeCommand({ text })
      assert.deepEqual(calls, [`agent.command:${JSON.stringify({ text, source: 'text' })}`])
    })

    it('turns backend errors into an ERROR answer with the code', async () => {
      api.agent.command = async () => {
        throw new ApiError(429, 'RATE_LIMITED', 'Too many requests')
      }
      const res = await handlers.executeCommand({ text: 'hi' })
      assert.deepEqual(res.error, { code: 'RATE_LIMITED' })
      assert.equal(res.intent, 'ERROR')
      assert.match(res.message, /quá nhanh/)
    })

    it('answers UNAUTHORIZED when signed out', async () => {
      await client.signOut()
      const res = await handlers.executeCommand({ text: 'hi' })
      assert.equal(res.error?.code, 'UNAUTHORIZED')
      assert.equal(calls.filter((c) => c.startsWith('agent.')).length, 0)
    })
  })

  it('confirm / reject validate the action id', async () => {
    assert.equal((await handlers.confirmAction('abc-123')).success, true)
    assert.equal((await handlers.rejectAction('abc-123')).success, true)
    assert.equal((await handlers.confirmAction('../x')).error?.code, 'VALIDATION_ERROR')
    assert.equal((await handlers.rejectAction(42)).error?.code, 'VALIDATION_ERROR')
    assert.deepEqual(calls, ['agent.confirm:abc-123', 'agent.reject:abc-123'])
  })

  describe('names conversations', () => {
    const OTHER = '33333333-3333-4333-8333-333333333333'
    const ids = [CONVERSATION, OTHER]
    const named = ids.map((id) => ({ id, title: 'Họp nhóm', titledAt: null }))
    const titles = { titles: [{ conversation: 1, title: 'Họp nhóm' }] }
    const sent = (deviceAnswer?: unknown): string =>
      `history.titles:${ids.join()}:${JSON.stringify(deviceAnswer)}`
    const prompted = `history.titlesPrompt:${ids.join()}`

    it('with the online model, or the rules of the server', async () => {
      assert.deepEqual(await handlers.nameConversations({ ids }), named)
      await handlers.nameConversations({ ids, localModel: 'someone-elses:1b' })
      assert.deepEqual(calls, [sent(), sent()])
    })

    it('with the model on this computer, which has no time for it while it is asked something else', async () => {
      localAnswer = { installed: true, answer: titles }
      assert.deepEqual(await handlers.nameConversations({ ids, localModel: MODEL }), named)
      assert.deepEqual(calls.splice(0), [prompted, 'llm.ask:yields', sent(titles)])
      localAnswer = { installed: true, answer: null, interrupted: true }
      assert.equal(await handlers.nameConversations({ ids, localModel: MODEL }), null)
      assert.deepEqual(calls, [prompted, 'llm.ask:yields'])
    })

    it('without an online model when the one on this computer fails or is not needed', async () => {
      localAnswer = { installed: true, answer: null }
      await handlers.nameConversations({ ids, localModel: MODEL })
      assert.deepEqual(calls.splice(0), [prompted, 'llm.ask:yields', sent(null)])
      api.history.titlesPrompt = async () => ({ request: null })
      await handlers.nameConversations({ ids, localModel: MODEL })
      assert.deepEqual(calls, [sent(null)])
    })

    it('with the online one as long as there is none on this computer', async () => {
      localAnswer = { installed: false }
      await handlers.nameConversations({ ids, localModel: MODEL })
      assert.deepEqual(calls, [prompted, 'llm.ask:yields', sent()])
    })

    it('after checking what it is asked for', async () => {
      const many = Array.from({ length: 21 }, (_, i) => CONVERSATION.slice(0, -2) + (10 + i))
      for (const bad of [undefined, 'x', {}, { ids: [] }, { ids: ['../me'] }, { ids: many }])
        await assert.rejects(handlers.nameConversations(bad), /VALIDATION_ERROR/)
      assert.deepEqual(calls, [])
      await handlers.nameConversations({ ids: [...ids, ...ids] })
      assert.deepEqual(calls, [sent()], 'each once')
      api.history.titles = async () => {
        throw new ApiError(429, 'RATE_LIMITED', 'x')
      }
      await assert.rejects(handlers.nameConversations({ ids }), /RATE_LIMITED/)
    })
  })

  it('pages history and rejects invalid cursors and ids before calling the server', async () => {
    await handlers.listConversations('cursor-one')
    await handlers.listConversationMessages({ id: CONVERSATION, cursor: 'cursor-two' })
    await handlers.deleteConversation(CONVERSATION)
    await handlers.deleteAllConversations()
    await assert.rejects(handlers.deleteConversation('../me'), /VALIDATION_ERROR/)
    await assert.rejects(
      handlers.listConversationMessages({ id: CONVERSATION, cursor: 42 }),
      /VALIDATION_ERROR/
    )
    assert.deepEqual(calls, [
      'history.list:cursor-one',
      `history.messages:${CONVERSATION}:cursor-two`,
      `history.remove:${CONVERSATION}`,
      'history.removeAll'
    ])
  })

  it('returns only account preferences and preserves omitted settings on save', async () => {
    assert.deepEqual(await handlers.getUserSettings(), USER.settings)
    await handlers.updateUserSettings({ timeZone: 'Asia/Ho_Chi_Minh', requireConfirmation: false })
    await handlers.updateUserSettings({ ttsVoiceId: null })
    for (const input of [
      { timeZone: '+07:00' },
      { timeZone: 'nope' },
      {},
      { ttsVoiceId: '../other' },
      { email: 'other@example.com' },
      { requireConfirmation: 'false' }
    ]) {
      await assert.rejects(handlers.updateUserSettings(input), /VALIDATION_ERROR/)
    }
    assert.deepEqual(calls, [
      'me.updateSettings:{"timeZone":"Asia/Ho_Chi_Minh","requireConfirmation":false}',
      'me.updateSettings:{"ttsVoiceId":null}'
    ])
  })

  it('saves the language, and rejects other values', async () => {
    await handlers.updateUserSettings({ language: 'zh' })
    for (const input of [{ language: 'fr' }, { language: 'auto' }, { language: null }])
      await assert.rejects(handlers.updateUserSettings(input), /VALIDATION_ERROR/)
    assert.deepEqual(calls, ['me.updateSettings:{"language":"zh"}'])
  })

  it('saves the usual length of an event, within what the server takes', async () => {
    await handlers.updateUserSettings({ defaultEventMinutes: 45 })
    for (const defaultEventMinutes of [0, 4, 481, 30.5, '30', null])
      await assert.rejects(handlers.updateUserSettings({ defaultEventMinutes }), /VALIDATION_ERROR/)
    assert.deepEqual(calls, ['me.updateSettings:{"defaultEventMinutes":45}'])
  })

  it('passes on a pasted API key without spaces, and what is no key never leaves the machine', async () => {
    const key = `sk-ant-api03-${'x'.repeat(91)}1234`
    assert.deepEqual(await handlers.getLlmKeys(), NO_KEYS)
    const saved = await handlers.saveLlmKey({ provider: 'anthropic', apiKey: `  ${key}\n` })
    assert.equal(saved.active, 'anthropic')
    for (const apiKey of ['', 'short', `${key} ${key}`, `${key}\r\nX-Header: 1`, 42, undefined])
      await assert.rejects(
        handlers.saveLlmKey({ provider: 'anthropic', apiKey }),
        /INVALID_API_KEY/
      )
    assert.deepEqual(calls, ['me.llmKeys', `me.saveLlmKey:anthropic:${key}`])
  })

  it('takes only the providers the server knows', async () => {
    const apiKey = 'x'.repeat(40)
    for (const provider of ['mistral', '../me', '', 7, undefined]) {
      await assert.rejects(handlers.saveLlmKey({ provider, apiKey }), /VALIDATION_ERROR/)
      await assert.rejects(
        handlers.changeLlmKey({ provider, change: { active: true } }),
        /VALIDATION_ERROR/
      )
      await assert.rejects(handlers.removeLlmKey(provider), /VALIDATION_ERROR/)
      await assert.rejects(handlers.testLlmKey(provider), /VALIDATION_ERROR/)
    }
    await assert.rejects(handlers.saveLlmKey(apiKey), /VALIDATION_ERROR/)
    assert.deepEqual(calls, [])
  })

  it('chooses another model or provider, and passes on nothing else', async () => {
    const change = (wanted: unknown): Promise<unknown> =>
      handlers.changeLlmKey({ provider: 'openrouter', change: wanted })
    await change({ active: true })
    await change({ model: 'anthropic/claude-opus-5.5', apiKey: 'not asked for' })
    for (const bad of [undefined, {}, { active: false }, { model: 'a b' }, { model: 7 }])
      await assert.rejects(change(bad), /VALIDATION_ERROR/)
    assert.deepEqual(calls, [
      'me.changeLlmKey:openrouter:{"active":true}',
      'me.changeLlmKey:openrouter:{"model":"anthropic/claude-opus-5.5"}'
    ])
  })

  it('tells what trying the saved key showed', async () => {
    assert.equal(await handlers.testLlmKey('openai'), 'quota')
    assert.deepEqual(calls, ['me.testLlmKey:openai'])
    api.me.testLlmKey = async () => {
      throw new ApiError(503, 'LLM_KEY_REQUIRED', 'no key')
    }
    await assert.rejects(handlers.testLlmKey('openai'), /LLM_KEY_REQUIRED/)
  })

  it('changes no voice when a Gemini key comes or goes: Gemini reads only once it is chosen', async () => {
    const key = 'x'.repeat(39)
    await handlers.saveLlmKey({ provider: 'gemini', apiKey: key })
    await handlers.removeLlmKey('gemini')
    assert.deepEqual(calls, [`me.saveLlmKey:gemini:${key}`, 'me.removeLlmKey:gemini'])
  })

  it('reads the voices again after the key changed, because Gemini voices come with it', async () => {
    const reads = (): number => calls.filter((call) => call === 'tts.voices').length
    await handlers.getPiperVoices()
    await handlers.getPiperVoices()
    assert.equal(reads(), 1)
    await handlers.saveLlmKey({ provider: 'gemini', apiKey: 'x'.repeat(39) })
    await handlers.getPiperVoices()
    assert.equal(reads(), 2)
    await handlers.removeLlmKey('gemini')
    await handlers.getPiperVoices()
    assert.equal(reads(), 3)
  })

  describe('language and wake phrase', () => {
    afterEach(() => setLang('vi'))

    it('switches the texts and the on-device model together', async () => {
      localSpeechInstalled = true
      const status = await handlers.setPreferences({
        language: 'en',
        wakePhrase: ' Hey  calendar! '
      })
      assert.deepEqual(status, { available: true })
      assert.deepEqual(calls, ['local.use:en:Hey calendar'])
      assert.equal((await handlers.executeCommand({ text: ' ' })).message, en.commandEmpty)
    })

    it('rejects unknown languages and phrases that are not text', async () => {
      for (const bad of [
        undefined,
        { language: 'fr', wakePhrase: 'Salut' },
        { language: 'vi' },
        { language: 'vi', wakePhrase: 7 },
        { language: 'vi', wakePhrase: 'a'.repeat(500) }
      ]) {
        await assert.rejects(handlers.setPreferences(bad), /VALIDATION_ERROR/)
        await assert.rejects(handlers.checkWakePhrase(bad), /VALIDATION_ERROR/)
      }
      assert.deepEqual(calls, [])
    })

    it('checks a phrase without using it', async () => {
      assert.equal(
        await handlers.checkWakePhrase({ language: 'vi', wakePhrase: 'Alo' }),
        'too-short'
      )
      assert.equal(
        await handlers.checkWakePhrase({ language: 'vi', wakePhrase: 'Trợ lý ơi' }),
        null
      )
      assert.deepEqual(calls, ['local.check:vi:Alo', 'local.check:vi:Trợ lý ơi'])
    })
  })

  it('saves an installed voice and rejects absent voices', async () => {
    await assert.rejects(handlers.updateUserSettings({ ttsVoiceId: 'unknown' }), /VALIDATION_ERROR/)
    await handlers.updateUserSettings({ ttsVoiceId: 'vi_VN-vivos-x_low' })
    assert.deepEqual(calls, ['tts.voices', 'me.updateSettings:{"ttsVoiceId":"vi_VN-vivos-x_low"}'])
  })

  it('listEvents renames query → q and drops invalid fields', async () => {
    await handlers.listEvents({
      timeMin: '2026-11-05T00:00:00+07:00',
      query: 'họp',
      maxResults: 999,
      junk: 1
    })
    assert.deepEqual(calls, [
      `calendar.list:${JSON.stringify({ timeMin: '2026-11-05T00:00:00+07:00', q: 'họp' })}`
    ])
  })

  describe('updateEvent', () => {
    const id = 'abc123_20261216T030000Z'

    it('sends the changed details of the event and answers the event', async () => {
      const patch = {
        summary: '  Họp nhóm tuần  ',
        location: 'Phòng 402',
        description: null,
        reminders: [30, 1440, 30],
        repeat: 'weekly',
        color: 'tomato',
        showAs: 'free'
      }
      const event = await handlers.updateEvent({ id, patch })
      assert.equal(event.summary, 'Họp nhóm tuần')
      assert.deepEqual(calls, [
        `calendar.update:${id}:${JSON.stringify({ ...patch, summary: 'Họp nhóm tuần', reminders: [30, 1440] })}`
      ])
    })

    it('takes null as "put it back": the default notifications, no repeat, no tag', async () => {
      const patch = { location: null, reminders: null, repeat: null, color: null }
      await handlers.updateEvent({ id, patch })
      assert.deepEqual(calls, [`calendar.update:${id}:${JSON.stringify(patch)}`])
    })

    it('says whether one occurrence changes, the later ones too, or all of them', async () => {
      for (const scope of ['occurrence', 'following', 'series']) {
        const patch = { color: 'grape', scope }
        await handlers.updateEvent({ id, patch })
        assert.equal(calls.pop(), `calendar.update:${id}:${JSON.stringify(patch)}`)
      }
    })

    it('sends all that Google Calendar knows of an event', async () => {
      const at = '2026-12-16T10:00:00+07:00'
      for (const patch of [
        { start: at, end: '2026-12-16T11:30:00+07:00' },
        { start: at },
        { end: '2026-12-16T04:30:00.500Z' },
        { start: '2026-12-31', end: '2027-01-02', allDay: true },
        { start: at, allDay: false },
        { reminders: null, emailReminders: [0, 40_320] },
        { reminders: [10, 30, 60], emailReminders: [60, 1440] },
        { emailReminders: [] },
        { repeat: { every: 'daily', interval: 99, count: 730 } },
        { repeat: { every: 'weekly', interval: 2, days: ['mon', 'wed'], until: '2028-02-29' } },
        { repeat: { every: 'monthly', days: ['fri'], week: -1 }, scope: 'following' },
        { repeat: { every: 'monthly' } },
        { repeat: { every: 'yearly', count: 1 } },
        { visibility: 'private' },
        { visibility: null },
        { addGuests: ['lan@example.com'], removeGuests: ['a.b+c@mail.example.vn'] },
        { meet: true, notifyGuests: true },
        { meet: false, notifyGuests: false },
        { response: 'maybe' }
      ]) {
        await handlers.updateEvent({ id, patch })
        assert.equal(calls.pop(), `calendar.update:${id}:${JSON.stringify(patch)}`)
      }
      // As long as an id of Google Calendar can get.
      const long = 'a'.repeat(1024)
      await handlers.updateEvent({ id: long, patch: { meet: true } })
      assert.equal(calls.pop(), `calendar.update:${long}:{"meet":true}`)
    })

    it('sends each guest, e-mail and weekday once, the days of a week in their order', async () => {
      await handlers.updateEvent({
        id,
        patch: {
          addGuests: ['lan@example.com', 'lan@example.com'],
          emailReminders: [60, 60],
          repeat: { every: 'weekly', days: ['sun', 'mon', 'sun'] }
        }
      })
      const sent = {
        addGuests: ['lan@example.com'],
        emailReminders: [60],
        repeat: { every: 'weekly', days: ['mon', 'sun'] }
      }
      assert.deepEqual(calls, [`calendar.update:${id}:${JSON.stringify(sent)}`])
    })

    it('sends nothing for an id or a field the server would not take', async () => {
      for (const bad of [
        undefined,
        { id },
        { id, patch: {} },
        { id: '../me', patch: { location: 'x' } },
        { id: 'a'.repeat(1025), patch: { location: 'x' } },
        { id, patch: { summary: '   ' } },
        { id, patch: { summary: 'a'.repeat(501) } },
        { id, patch: { location: 7 } },
        { id, patch: { description: 'a'.repeat(8001) } },
        { id, patch: { reminders: [30, 60, 90, 120, 150, 180] } },
        { id, patch: { reminders: [-5] } },
        { id, patch: { reminders: [40_321] } },
        { id, patch: { reminders: [1.5] } },
        { id, patch: { reminders: '30' } },
        { id, patch: { repeat: 'custom' } },
        { id, patch: { color: 'red' } },
        { id, patch: { showAs: null } },
        { id, patch: { scope: 'series' } },
        { id, patch: { color: 'grape', scope: 'all' } },
        { id, patch: { color: 'grape', scope: null } },
        { id, patch: { seriesId: 'abc123' } },
        { id, patch: { constructor: 'x' } },
        // Times: with an offset, or whole days with allDay; a real day; the end after the start.
        { id, patch: { start: '2026-12-16T10:00:00' } },
        { id, patch: { start: '2026-12-16 10:00+07:00' } },
        { id, patch: { start: '2026-02-30T10:00:00+07:00' } },
        { id, patch: { start: '2026-12-16T25:00:00+07:00' } },
        { id, patch: { start: 1_766_000_000_000 } },
        { id, patch: { start: null } },
        { id, patch: { start: '2026-12-16' } },
        { id, patch: { start: '2026-12-16', allDay: false } },
        { id, patch: { start: '2026-02-30', allDay: true } },
        { id, patch: { start: '2026-12-16T10:00:00+07:00', allDay: true } },
        { id, patch: { start: '2026-12-16', end: '2026-12-16', allDay: true } },
        { id, patch: { start: '2026-12-16', end: '2026-12-16T10:00:00Z', allDay: true } },
        {
          id,
          patch: { start: '2026-12-16T10:00:00+07:00', end: '2026-12-16T03:00:00Z' }
        },
        { id, patch: { allDay: 'yes' } },
        { id, patch: { allDay: false } },
        // Repetitions that say nothing, too much or two things at once.
        { id, patch: { repeat: {} } },
        { id, patch: { repeat: [] } },
        { id, patch: { repeat: 7 } },
        { id, patch: { repeat: { every: 'hourly' } } },
        { id, patch: { repeat: { every: 'weekly', interval: 1 } } },
        { id, patch: { repeat: { every: 'weekly', interval: 100 } } },
        { id, patch: { repeat: { every: 'weekly', interval: '2' } } },
        { id, patch: { repeat: { every: 'weekly', days: [] } } },
        { id, patch: { repeat: { every: 'weekly', days: ['monday'] } } },
        { id, patch: { repeat: { every: 'weekly', days: 'mon' } } },
        { id, patch: { repeat: { every: 'weekly', days: ['mon'], week: 1 } } },
        { id, patch: { repeat: { every: 'daily', days: ['mon'] } } },
        { id, patch: { repeat: { every: 'yearly', days: ['mon'], week: 1 } } },
        { id, patch: { repeat: { every: 'monthly', days: ['mon'] } } },
        { id, patch: { repeat: { every: 'monthly', week: 1 } } },
        { id, patch: { repeat: { every: 'monthly', days: ['mon', 'tue'], week: 1 } } },
        { id, patch: { repeat: { every: 'monthly', days: ['mon'], week: 5 } } },
        { id, patch: { repeat: { every: 'weekly', until: '2027-02-30' } } },
        { id, patch: { repeat: { every: 'weekly', until: '2027-06-30T00:00:00Z' } } },
        { id, patch: { repeat: { every: 'weekly', count: 0 } } },
        { id, patch: { repeat: { every: 'weekly', count: 731 } } },
        { id, patch: { repeat: { every: 'weekly', count: 3, until: '2027-06-30' } } },
        { id, patch: { repeat: { every: 'weekly', rrule: 'FREQ=SECONDLY' } } },
        // E-mails count among the five notifications.
        { id, patch: { emailReminders: null } },
        { id, patch: { emailReminders: [40_321] } },
        { id, patch: { reminders: [10, 20, 30], emailReminders: [10, 20, 30] } },
        { id, patch: { visibility: 'confidential' } },
        { id, patch: { addGuests: [] } },
        { id, patch: { addGuests: 'lan@example.com' } },
        { id, patch: { addGuests: ['Lan'] } },
        { id, patch: { addGuests: ['lan@home'] } },
        { id, patch: { addGuests: ['lan @example.com'] } },
        { id, patch: { addGuests: ['lan@example.com,nam@example.com'] } },
        { id, patch: { addGuests: ['Lan <lan@example.com>'] } },
        { id, patch: { addGuests: [`${'a'.repeat(243)}@example.com`] } },
        { id, patch: { addGuests: Array.from({ length: 51 }, (_, i) => `g${i}@example.com`) } },
        { id, patch: { removeGuests: [null] } },
        { id, patch: { meet: 'yes' } },
        { id, patch: { response: 'none' } },
        { id, patch: { notifyGuests: 1 } },
        { id, patch: { notifyGuests: true } },
        { id, patch: { notifyGuests: true, scope: 'series' } }
      ]) {
        await assert.rejects(handlers.updateEvent(bad), /VALIDATION_ERROR/, JSON.stringify(bad))
      }
      assert.deepEqual(calls, [])
    })
  })

  describe('auth', () => {
    it('reports the signed-in user and server Google config', async () => {
      const s = await handlers.getAuthStatus()
      assert.equal(s.isAuthenticated, true)
      assert.equal(s.userEmail, 'user@example.com')
      assert.equal(s.calendarProvider, 'google')
      assert.equal(s.isConfigured, true)
      assert.equal(s.backendUrl, 'http://backend.test:4000')
      assert.equal(s.devLoginAvailable, false)
    })

    it('reports signed out without calling the backend', async () => {
      await client.signOut()
      calls.length = 0
      const s = await handlers.getAuthStatus()
      assert.equal(s.isAuthenticated, false)
      assert.equal(s.isConfigured, null)
      assert.deepEqual(calls, [])
    })

    it('stays signed in (with an error code) when the server is unreachable', async () => {
      api.auth.status = async () => {
        throw new ApiError(0, 'BACKEND_UNREACHABLE', 'down')
      }
      const s = await handlers.getAuthStatus()
      assert.equal(s.isAuthenticated, true)
      assert.equal(s.error, 'BACKEND_UNREACHABLE')
      assert.equal(s.calendarProvider, 'local') // from the stored user
    })

    it('Google sign-in stores the new session; failures carry the error code', async () => {
      const ok = await handlers.signInWithGoogle()
      assert.equal(ok.isAuthenticated, true)
      assert.equal(ok.error, undefined)

      googleSignIn = async () => {
        throw new LoginError('access_denied')
      }
      const denied = await handlers.signInWithGoogle()
      assert.equal(denied.error, 'access_denied')
      assert.match(denied.errorMessage ?? '', /từ chối/)
    })

    it('a second sign-in or cancelSignIn aborts the pending attempt', async () => {
      const signals: AbortSignal[] = []
      googleSignIn = (signal) =>
        new Promise((_resolve, reject) => {
          signals.push(signal)
          signal.addEventListener('abort', () => reject(new LoginError('SIGN_IN_CANCELLED')))
        })
      const first = handlers.signInWithGoogle()
      await new Promise((r) => setImmediate(r))
      void handlers.cancelSignIn()
      assert.equal((await first).error, 'SIGN_IN_CANCELLED')
      assert.equal(signals[0]?.aborted, true)
    })

    it('dev sign-in uses VOICE_BACKEND_DEV_EMAIL and maps 404 to DEV_LOGIN_UNAVAILABLE', async () => {
      const hidden = await handlers.signInDev()
      assert.equal(hidden.error, 'DEV_LOGIN_UNAVAILABLE')

      make({ VOICE_BACKEND_DEV_EMAIL: 'dev@example.com' })
      const ok = await handlers.signInDev()
      assert.equal(ok.devLoginAvailable, true)
      assert.equal(ok.error, undefined)
      assert.ok(calls.includes('auth.devLogin:dev@example.com'))

      api.auth.devLogin = async () => {
        throw new ApiError(404, 'NOT_FOUND', 'Route not found')
      }
      assert.equal((await handlers.signInDev()).error, 'DEV_LOGIN_UNAVAILABLE')
    })

    it('signOut returns a signed-out status', async () => {
      const s = await handlers.signOut()
      assert.equal(s.isAuthenticated, false)
      assert.equal(client.isSignedIn, false)
    })

    it('disconnectGoogle failure keeps the session and reports the error', async () => {
      const s = await handlers.disconnectGoogle()
      assert.equal(s.isAuthenticated, true)
      assert.equal(s.error, 'INTERNAL')
    })
  })

  describe('this machine', () => {
    it('hands checked window settings to the desktop', async () => {
      const settings = { textSize: 115, alwaysOnTop: true, shortcut: 'CommandOrControl+Alt+L' }
      assert.deepEqual(await handlers.applyWindowSettings(settings), { shortcutActive: true })
      assert.deepEqual(await handlers.applyWindowSettings({ ...settings, shortcut: null }), {
        shortcutActive: false
      })
      for (const bad of [
        undefined,
        { ...settings, textSize: 400 },
        { ...settings, alwaysOnTop: 'yes' },
        { ...settings, shortcut: 'A' },
        { textSize: 100, alwaysOnTop: false }
      ])
        await assert.rejects(handlers.applyWindowSettings(bad), /VALIDATION_ERROR/)
      assert.deepEqual(calls, [
        `desktop.window:${JSON.stringify(settings)}`,
        `desktop.window:${JSON.stringify({ ...settings, shortcut: null })}`
      ])
    })

    it('brings the window to the front', async () => {
      await handlers.showWindow()
      assert.deepEqual(calls, ['desktop.show'])
    })

    it('tells the version of the app and its server', async () => {
      assert.deepEqual(await handlers.getAppInfo(), {
        version: '1.2.3',
        windowControls: true,
        serverUrl: 'http://backend.test:4000'
      })
    })

    it('checks the connection by asking the server', async () => {
      let answer = '{"status":"ok"}'
      const asked: string[] = []
      const server = createServer((req, res) => {
        asked.push(`${req.method} ${req.url}`)
        res.end(answer)
      })
      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
      const { port } = server.address() as AddressInfo
      make({ VOICE_BACKEND_URL: `http://127.0.0.1:${port}/` })

      const up = await handlers.checkServer()
      assert.ok(up.reachable && up.latencyMs >= 0 && up.latencyMs < 5000)
      answer = '<html>another program</html>'
      assert.equal((await handlers.checkServer()).reachable, false)
      server.closeAllConnections()
      await new Promise((done) => server.close(done))
      assert.deepEqual(await handlers.checkServer(), {
        reachable: false,
        code: 'BACKEND_UNREACHABLE'
      })
      assert.deepEqual(asked, ['GET /health', 'GET /health'])
    })
  })

  describe('feedback', () => {
    const sent = (): unknown[] =>
      calls
        .filter((call) => call.startsWith('feedback.send:'))
        .map((call) => JSON.parse(call.slice('feedback.send:'.length)))

    it('sends an idea as it was written, without details', async () => {
      await handlers.getFeedbackDetails(null)
      await handlers.sendFeedback({ kind: 'idea', message: '  Thêm lịch âm\n', withDetails: false })
      assert.deepEqual(sent(), [{ kind: 'idea', message: 'Thêm lịch âm' }])
    })

    it('sends the details the user was shown, not what went wrong since', async () => {
      const list = api.calendar.list
      api.calendar.list = async () => {
        throw new ApiError(502, 'UPSTREAM_ERROR', 'Không đọc được "Họp với Lan"')
      }
      await assert.rejects(handlers.listEvents())
      await assert.rejects(handlers.listEvents())
      api.calendar.list = list
      const details = await handlers.getFeedbackDetails(null)
      assert.deepEqual(
        { ...details, errors: details.errors.map(({ action, code }) => `${action} ${code}`) },
        {
          appVersion: '1.2.3',
          system: 'linux 7.0.0 x64',
          language: 'vi',
          model: null,
          errors: ['listEvents UPSTREAM_ERROR']
        }
      )
      assert.ok(Math.abs(Date.parse(details.errors[0].at) - Date.now()) < 5000)

      await assert.rejects(handlers.deleteConversation('x'))
      await handlers.sendFeedback({ kind: 'bug', message: 'Không thấy lịch', withDetails: true })
      assert.deepEqual(sent(), [{ kind: 'bug', message: 'Không thấy lịch', details }])
      assert.equal(JSON.stringify(sent()).includes('Lan'), false)
    })

    it('names the model that answers', async () => {
      const model = async (local: unknown): Promise<string | null> =>
        (await handlers.getFeedbackDetails(local)).model
      assert.equal(await model(MODEL), `${localModelName(MODEL)} (not-installed)`)
      api.me.llmKeys = async () => ({
        enabled: true,
        active: 'openai',
        keys: [
          {
            provider: 'openai',
            configured: true,
            keyHint: 'abcd',
            model: 'gpt-x',
            models: ['gpt-x']
          }
        ]
      })
      assert.equal(await model(null), 'gpt-x')
      api.me.llmKeys = async () => {
        throw new ApiError(0, 'BACKEND_UNREACHABLE', 'down')
      }
      assert.equal(await model(null), null)
    })

    it('remembers failures that are reported in an answer too, the newest ten', async () => {
      api.agent.command = async () => {
        throw new ApiError(429, 'RATE_LIMITED', 'slow down')
      }
      await handlers.executeCommand({ text: 'Mai có lịch gì?' })
      const codes = async (): Promise<string[]> =>
        (await handlers.getFeedbackDetails(null)).errors.map(({ code }) => code)
      assert.deepEqual(await codes(), ['RATE_LIMITED'])
      for (let i = 10; i < 22; i++) {
        api.agent.command = async () => {
          throw new ApiError(500, `HTTP_${i}`, 'x')
        }
        await handlers.executeCommand({ text: 'Mai có lịch gì?' })
      }
      const last = await codes()
      assert.equal(last.length, 10)
      assert.deepEqual([last[0], last[9]], ['HTTP_21', 'HTTP_12'])
    })

    it('refuses what the form cannot send, and passes on why it was not sent', async () => {
      const fine = { kind: 'bug', message: 'Lỗi', withDetails: false }
      for (const wrong of [
        undefined,
        { ...fine, kind: 'praise' },
        { ...fine, message: ' \n' },
        { ...fine, message: 5 },
        { ...fine, message: 'x'.repeat(4001) }
      ])
        await assert.rejects(handlers.sendFeedback(wrong), /VALIDATION_ERROR/)
      assert.deepEqual(sent(), [])
      api.feedback.send = async () => {
        throw new ApiError(0, 'BACKEND_UNREACHABLE', 'down')
      }
      await assert.rejects(handlers.sendFeedback(fine), /BACKEND_UNREACHABLE/)
    })
  })

  describe('account', () => {
    it('saves a copy of the data where the user says', async () => {
      assert.equal(await handlers.exportData(), true)
      assert.match(files[0].name, /^voice-calendar-\d{4}-\d\d-\d\d\.json$/)
      assert.deepEqual(JSON.parse(files[0].content), await api.me.exportData())
      saves = false
      assert.equal(await handlers.exportData(), false)
    })

    it('reports why the data could not be read, without asking where to save it', async () => {
      api.me.exportData = async () => {
        throw new ApiError(429, 'RATE_LIMITED', 'slow down')
      }
      await assert.rejects(handlers.exportData(), /RATE_LIMITED/)
      assert.deepEqual(files, [])
    })

    it('ends this session too when signing out everywhere or deleting the account', async () => {
      assert.equal((await handlers.signOutEverywhere()).isAuthenticated, false)
      assert.equal(client.isSignedIn, false)
      await client.signIn(tokens(4))
      assert.equal((await handlers.deleteAccount()).isAuthenticated, false)
      assert.equal(client.isSignedIn, false)
      assert.deepEqual(calls, ['auth.logoutAll', 'me.remove'])
    })

    it('stays signed in when the server could not do it', async () => {
      const down = async (): Promise<never> => {
        throw new ApiError(0, 'BACKEND_UNREACHABLE', 'down')
      }
      api.auth.logoutAll = down
      api.me.remove = down
      await assert.rejects(handlers.signOutEverywhere(), /BACKEND_UNREACHABLE/)
      await assert.rejects(handlers.deleteAccount(), /BACKEND_UNREACHABLE/)
      assert.equal(client.isSignedIn, true)
    })
  })

  describe('voice', () => {
    it('transcribeAudio normalizes the request and keeps the old result shape', async () => {
      const r = await handlers.transcribeAudio({
        audioBase64: 'AAAA',
        sampleRate: 16000,
        language: 'en',
        interactionId: 'f3b1-uuid',
        durationMs: 1234
      })
      assert.equal(r.text, 'xin chào')
      assert.equal(r.durationMs, 321) // backend latencyMs
      assert.deepEqual(calls, [
        `voice.transcribe:${JSON.stringify({ audioBase64: 4, mimeType: 'audio/wav', sampleRate: 16000, language: 'en', interactionId: 'f3b1-uuid' })}`
      ])
      calls.length = 0
      await handlers.transcribeAudio({ audioBase64: 'AAAA', language: 'fr', sampleRate: 1 })
      assert.deepEqual(calls, [
        `voice.transcribe:${JSON.stringify({ audioBase64: 4, mimeType: 'audio/wav' })}`
      ])
      assert.equal(timesGivenWay, 2, 'the model on this computer makes room for each')
    })

    it('listens on this machine without calling the server, signed in or not', async () => {
      localSpeechInstalled = true
      const heard = await handlers.listenLocally(new Float32Array(16))
      assert.deepEqual(heard, {
        wake: true,
        command: true,
        text: 'Mai có lịch gì',
        startSample: 8
      })
      assert.deepEqual(calls, ['local.listen:16'])
      for (const bad of [undefined, [0.1, 0.2], new Float32Array(0), new Float32Array(9_600_001)])
        await assert.rejects(handlers.listenLocally(bad), /VALIDATION_ERROR/)
      assert.deepEqual(calls, ['local.listen:16'])
    })

    it('loads the on-device model only when asked to, and only when it is installed', async () => {
      localSpeechInstalled = false
      assert.deepEqual(await handlers.getLocalSpeechStatus({ warmUp: true }), { available: false })
      localSpeechInstalled = true
      assert.equal((await handlers.getLocalSpeechStatus()).available, true)
      assert.deepEqual(calls, [])
      await handlers.getLocalSpeechStatus({ warmUp: true })
      assert.deepEqual(calls, ['local.warmUp'])
    })

    it('transcribeAudio rejects empty audio with a parsable code', async () => {
      await assert.rejects(handlers.transcribeAudio({ audioBase64: '' }), (e: Error) => {
        assert.equal(parseIpcError(e).code, 'VALIDATION_ERROR')
        return true
      })
    })

    it('piperSynthesize converts rate to lengthScale and never forwards junk', async () => {
      await handlers.piperSynthesize({ text: 'Xin chào', rate: 2, voiceId: '../evil', pitch: 3 })
      await handlers.piperSynthesize({ text: 'Xin chào', rate: 1 })
      assert.deepEqual(calls, [
        `tts.synthesize:${JSON.stringify({ text: 'Xin chào', lengthScale: 0.5 })}`,
        `tts.synthesize:${JSON.stringify({ text: 'Xin chào' })}`
      ])
    })

    it('piperSynthesize tells why Piper stood in for Gemini, only when the server says a reason it knows', async () => {
      const synthesize = api.tts.synthesize
      const spoken = async (fallback?: string): Promise<{ voiceId: string; fallback?: string }> => {
        api.tts.synthesize = async (p) => {
          const result = await synthesize(p)
          return fallback === undefined ? result : { ...result, fallback: fallback as TtsFallback }
        }
        return handlers.piperSynthesize({ text: 'Xin chào' })
      }
      assert.equal((await spoken('quota')).fallback, 'quota')
      assert.equal((await spoken('no-key')).fallback, 'no-key')
      assert.equal(
        'fallback' in (await spoken()),
        false,
        'the chosen voice spoke, or an older server'
      )
      assert.equal('fallback' in (await spoken('tired')), false, 'a reason the app cannot tell')
    })

    it('getPiperStatus is unavailable while signed out, available with voices when signed in', async () => {
      const on = await handlers.getPiperStatus()
      assert.equal(on.isAvailable, true)
      assert.equal(on.activeVoiceName, 'VIVOS')
      assert.equal(on.engineType, 'executable')

      await client.signOut()
      const off = await handlers.getPiperStatus()
      assert.equal(off.isAvailable, false)
      assert.equal(off.error, 'UNAUTHORIZED')
      assert.deepEqual(await handlers.getPiperVoices(), [])
    })

    it('caches the voice list and checks it before saving a voice', async () => {
      await handlers.getPiperVoices()
      await handlers.getPiperVoices()
      assert.equal(calls.filter((c) => c === 'tts.voices').length, 1)

      assert.equal(await handlers.setPiperVoice('vi_VN-unknown'), false)
      assert.equal(await handlers.setPiperVoice('vi_VN-vivos-x_low'), true)
      assert.ok(
        calls.includes(`me.updateSettings:${JSON.stringify({ ttsVoiceId: 'vi_VN-vivos-x_low' })}`)
      )
      assert.equal(calls.filter((c) => c.startsWith('me.updateSettings')).length, 1)
    })

    it('getSttStatus maps the backend status', async () => {
      assert.deepEqual(await handlers.getSttStatus(), {
        activeProviderId: 'gemini',
        activeProviderName: 'gemini',
        isCloudAvailable: true
      })
    })
  })

  it('ipcError embeds the code so the renderer can parse it back', () => {
    const wrapped = ipcError(new ApiError(503, 'TTS_UNAVAILABLE', 'TTS is disabled'))
    const asSeenByRenderer = new Error(
      `Error invoking remote method 'tts:piper:synthesize': Error: ${wrapped.message}`
    )
    const parsed = parseIpcError(asSeenByRenderer)
    assert.equal(parsed.code, 'TTS_UNAVAILABLE')
    assert.match(parsed.message, /giọng đọc/)
  })
})
