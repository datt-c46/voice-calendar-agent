import type {
  AgentCommandInput,
  AgentCommandResponse,
  BackendAuthStatus,
  CalendarEventDTO,
  CalendarStatusDTO,
  ConversationMessage,
  ConversationSummary,
  ConversationTitle,
  CursorPage,
  DevicePromptInput,
  DeviceQuestion,
  Lang,
  LlmKeyChange,
  LlmKeyCheck,
  LlmKeysStatus,
  LlmRequest,
  SttResult,
  SttStatus,
  SynthesizeJson,
  TokenResponse,
  TtsStatus,
  TtsVoiceList,
  UpdateEventInput,
  UserDTO
} from '../../shared/backend'
import type { FeedbackDetails, FeedbackKind } from '../../shared/feedback'
import type { LlmProvider } from '../../shared/llmProviders'
import type { BackendClient } from './backend-client'

/** Voice uploads and LLM calls can be slow; the server's own request timeout is 60 s. */
const SLOW_TIMEOUT_MS = 65_000
/** The most the server gives at once: a conversation is always read to its end. */
const MESSAGES_PER_PAGE = 100

export interface CalendarListQuery {
  timeMin?: string
  timeMax?: string
  q?: string
  maxResults?: number
  timeZone?: string
}

/** Typed voice-backend endpoints (paths relative to `/api/v1`, see voice-backend/docs/openapi.json). */
// The return type is inferred on purpose and exported as `BackendApi` below.
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function createBackendApi(client: BackendClient) {
  return {
    auth: {
      status: () => client.request<BackendAuthStatus>('GET', '/auth/status'),
      disconnectGoogle: () => client.request<BackendAuthStatus>('POST', '/auth/google/disconnect'),
      logoutAll: () => client.request<void>('POST', '/auth/logout-all'),
      devLogin: (email: string) =>
        client.publicRequest<TokenResponse>('POST', '/auth/dev-login', {
          email,
          displayName: 'Developer'
        })
    },
    me: {
      get: () => client.request<UserDTO>('GET', '/me'),
      updateSettings: (patch: Partial<UserDTO['settings']>) =>
        client.request<UserDTO>('PATCH', '/me/settings', patch),
      llmKeys: () => client.request<LlmKeysStatus>('GET', '/me/llm-keys'),
      saveLlmKey: (provider: LlmProvider, apiKey: string) =>
        client.request<LlmKeysStatus>('PUT', `/me/llm-keys/${provider}`, { apiKey }),
      changeLlmKey: (provider: LlmProvider, change: LlmKeyChange) =>
        client.request<LlmKeysStatus>('PATCH', `/me/llm-keys/${provider}`, change),
      removeLlmKey: (provider: LlmProvider) =>
        client.request<LlmKeysStatus>('DELETE', `/me/llm-keys/${provider}`),
      testLlmKey: (provider: LlmProvider) =>
        client.request<{ result: LlmKeyCheck }>('POST', `/me/llm-keys/${provider}/test`),
      /** The document is only passed on to a file. */
      exportData: () =>
        client.request<unknown>('GET', '/me/export', undefined, { timeoutMs: SLOW_TIMEOUT_MS }),
      remove: () => client.request<void>('DELETE', '/me')
    },
    feedback: {
      send: (input: { kind: FeedbackKind; message: string; details?: FeedbackDetails }) =>
        client.request<{ id: string }>('POST', '/feedback', input)
    },
    history: {
      list: (cursor?: string) =>
        client.request<CursorPage<ConversationSummary>>(
          'GET',
          '/conversations' + pageQuery(cursor)
        ),
      messages: (id: string, cursor?: string) =>
        client.request<CursorPage<ConversationMessage>>(
          'GET',
          `/conversations/${encodeURIComponent(id)}/messages${pageQuery(cursor, MESSAGES_PER_PAGE)}`
        ),
      remove: (id: string) =>
        client.request<void>('DELETE', `/conversations/${encodeURIComponent(id)}`),
      removeAll: () => client.request<void>('DELETE', '/conversations'),
      /** null: none of these conversations needs a model for its title. */
      titlesPrompt: (ids: string[]) =>
        client.request<{ request: LlmRequest | null }>(
          'POST',
          '/conversations/titles/device-prompt',
          { ids }
        ),
      /** With the answer to that request, even when it is null, the server asks no online model. */
      titles: (ids: string[], deviceAnswer?: Record<string, unknown> | null) =>
        client.request<{ items: ConversationTitle[] }>(
          'POST',
          '/conversations/titles',
          { ids, ...(deviceAnswer === undefined ? {} : { deviceAnswer }) },
          { timeoutMs: SLOW_TIMEOUT_MS }
        )
    },
    agent: {
      /** null: the message needs no model. Nothing is stored yet. */
      devicePrompt: (input: DevicePromptInput) =>
        client.request<DeviceQuestion>('POST', '/agent/device-prompt', input),
      command: (input: AgentCommandInput) =>
        client.request<AgentCommandResponse>('POST', '/agent/command', input, {
          timeoutMs: SLOW_TIMEOUT_MS
        }),
      confirm: (actionId: string) =>
        client.request<AgentCommandResponse>(
          'POST',
          `/agent/actions/${encodeURIComponent(actionId)}/confirm`,
          undefined,
          { timeoutMs: SLOW_TIMEOUT_MS }
        ),
      reject: (actionId: string) =>
        client.request<AgentCommandResponse>(
          'POST',
          `/agent/actions/${encodeURIComponent(actionId)}/reject`
        )
    },
    calendar: {
      status: () => client.request<CalendarStatusDTO>('GET', '/calendar/status'),
      list: (query: CalendarListQuery = {}) => {
        const params = new URLSearchParams()
        for (const [key, value] of Object.entries(query)) {
          if (value !== undefined && value !== '') params.set(key, String(value))
        }
        const qs = params.toString()
        return client.request<{ items: CalendarEventDTO[] }>(
          'GET',
          `/calendar/events${qs ? `?${qs}` : ''}`
        )
      },
      update: (id: string, patch: UpdateEventInput) =>
        client.request<CalendarEventDTO>(
          'PATCH',
          `/calendar/events/${encodeURIComponent(id)}`,
          patch
        )
    },
    voice: {
      transcribe: (p: {
        audioBase64: string
        mimeType?: string
        sampleRate?: number
        language?: Lang
        interactionId?: string
      }) =>
        client.request<SttResult>('POST', '/voice/transcribe', p, { timeoutMs: SLOW_TIMEOUT_MS }),
      sttStatus: () => client.request<SttStatus>('GET', '/voice/stt/status')
    },
    tts: {
      synthesize: (p: {
        text: string
        language?: Lang
        voiceId?: string
        lengthScale?: number
        speakerId?: number
      }) =>
        client.request<SynthesizeJson>(
          'POST',
          '/tts/synthesize',
          { ...p, responseFormat: 'base64' },
          { timeoutMs: SLOW_TIMEOUT_MS }
        ),
      voices: () => client.request<TtsVoiceList>('GET', '/tts/voices'),
      status: () => client.request<TtsStatus>('GET', '/tts/status')
    }
  }
}

export type BackendApi = ReturnType<typeof createBackendApi>

function pageQuery(cursor?: string, limit?: number): string {
  const query = new URLSearchParams({
    ...(limit ? { limit: String(limit) } : {}),
    ...(cursor ? { cursor } : {})
  }).toString()
  return query && '?' + query
}
