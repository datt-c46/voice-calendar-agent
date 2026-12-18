import {
  TTS_FALLBACKS,
  type AgentCommandInput,
  type CalendarEventDTO,
  type CalendarStatusDTO,
  type ConversationTitle,
  type DevicePromptInput,
  type TokenResponse,
  type TtsVoice
} from '../../shared/backend'
import { describeError } from '../../shared/errors'
import type { FeedbackDetails } from '../../shared/feedback'
import { getLang, isLang, setLang, text } from '../../shared/i18n'
import type {
  AgentCommandResult,
  AppInfoDTO,
  AppPreferences,
  AuthStatusDTO,
  CalendarAgentAPI,
  LocalSpeechStatusDTO,
  PiperStatusDTO,
  PiperSynthesizeResult,
  PiperVoiceModelInfo,
  ServerCheckDTO,
  STTResult,
  STTStatusDTO,
  WindowSettings,
  WindowSettingsResult
} from '../../shared/ipc'
import { isLocalModel, localModelName, type LocalModelId } from '../../shared/localModels'
import type { BackendApi } from './api'
import type { BackendClient } from './backend-client'
import type { BackendConfig } from './config'
import type { HardwareProbe } from '../llm/hardware'
import type { LocalLlm } from '../llm/localLlm'
import type { LocalSpeech } from '../speech/localSpeech'
import { createErrorLog } from './errorLog'
import { eventId, eventPatch } from './event-input'
import { ApiError, readJson, send } from './http'
import { LoginError } from './login'
import {
  apiKey,
  conversationId,
  conversationIds,
  feedback,
  llmKeyChange,
  localModelId,
  llmProvider,
  pageCursor,
  settingsPatch,
  windowSettings
} from './preference-input'
import { cleanWakePhrase } from '../../shared/wakePhrase'

/** Every `window.api` method except the event subscriptions; arguments come from the renderer and are untrusted. */
export type IpcHandlers = {
  [K in Exclude<keyof CalendarAgentAPI, 'onAuthChanged' | 'onShortcut'>]: (
    arg?: unknown
  ) => ReturnType<CalendarAgentAPI[K]>
}

/** What the handlers need from Electron itself (see src/main/desktop.ts). */
export interface Desktop {
  info: Omit<AppInfoDTO, 'serverUrl'>
  /** The operating system and its version. */
  system: string
  applyWindowSettings(settings: WindowSettings): WindowSettingsResult
  /** Brings the window to the front, also when it is minimized. */
  showWindow(): void
  /** Asks the user where to save the file; false when they cancelled. */
  saveFile(suggestedName: string, content: string): Promise<boolean>
}

export interface HandlerDeps {
  client: BackendClient
  api: BackendApi
  config: BackendConfig
  signInWithGoogle(signal: AbortSignal): Promise<TokenResponse>
  /** The on-device speech model. */
  localSpeech: LocalSpeech
  /** The language model on this computer. */
  localLlm: LocalLlm
  /** What this computer has for that model: RAM, graphics card, free disk. */
  hardware: HardwareProbe
  desktop: Desktop
  now?: () => number
  log?: (message: string, error?: unknown) => void
}

/** A pasted email or article to work on fits in; the server takes no more either. */
const MAX_COMMAND_CHARS = 8000
/** ~10 MB of audio once decoded (server MAX_AUDIO_BYTES). */
const MAX_AUDIO_BASE64_CHARS = 14_000_000
/** 10 minutes of 16 kHz audio. */
const MAX_LOCAL_SAMPLES = 9_600_000
const VOICES_TTL_MS = 5 * 60_000
const SERVER_CHECK_TIMEOUT_MS = 5_000
const ACTION_ID = /^[A-Za-z0-9-]{1,64}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** `AgentChoiceDTO.id`: question id + option number or "cancel". */
const CHOICE_ID = /^[a-f0-9]{12}-(?:\d{1,2}|cancel)$/
const MAX_CHOICE_IDS = 20

/** One well-formed choice id, or a non-empty list of them (deduplicated); anything else is dropped. */
function choiceIds(value: unknown): string | string[] | undefined {
  if (typeof value === 'string') return CHOICE_ID.test(value) ? value : undefined
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_CHOICE_IDS) return undefined
  if (!value.every((id): id is string => typeof id === 'string' && CHOICE_ID.test(id)))
    return undefined
  const unique = [...new Set(value)]
  return unique.length === 1 ? unique[0] : unique
}
const INTERACTION_ID = /^[A-Za-z0-9._:-]{1,128}$/
const VOICE_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/

function errorCode(error: unknown): string {
  if (error instanceof ApiError || error instanceof LoginError) return error.code
  return 'CLIENT_ERROR'
}

function errorMessage(error: unknown): string {
  const code = errorCode(error)
  return describeError(code, error instanceof Error ? error.message : String(error))
}

/** `ipcMain.handle` forwards only `Error.message`: embed the code so the renderer can recover it (parseIpcError). */
export function ipcError(error: unknown): Error {
  if (error instanceof ApiError || error instanceof LoginError)
    return new Error(`${error.code}: ${error.message}`)
  return error instanceof Error ? error : new Error(String(error))
}

function failure(code: string, message: string): AgentCommandResult {
  return { success: false, intent: 'ERROR', language: getLang(), message, error: { code } }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function optionalString(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.trim() !== '' && value.length <= max
    ? value.trim()
    : undefined
}

const MAX_WAKE_PHRASE_CHARS = 60

function preferences(value: unknown): AppPreferences {
  const language = isRecord(value) ? value['language'] : undefined
  const phrase = isRecord(value)
    ? optionalString(value['wakePhrase'], MAX_WAKE_PHRASE_CHARS)
    : undefined
  if (!isLang(language) || !phrase)
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid preferences')
  return { language, wakePhrase: cleanWakePhrase(phrase) }
}

const toPiperVoice = (v: TtsVoice): PiperVoiceModelInfo => ({
  id: v.id,
  name: v.name,
  lang: v.lang,
  isDefault: v.isDefault,
  ...(v.sampleRate !== undefined ? { sampleRate: v.sampleRate } : {}),
  ...(v.numSpeakers !== undefined ? { numSpeakers: v.numSpeakers } : {}),
  ...(v.quality !== undefined ? { quality: v.quality } : {})
})

export function createIpcHandlers(deps: HandlerDeps): IpcHandlers {
  const { client, api, config } = deps
  const now = deps.now ?? Date.now
  const errors = createErrorLog(now)
  /** The technical details the user was shown last: exactly those are sent. */
  let shownDetails: Promise<FeedbackDetails> | null = null
  let signInAbort: AbortController | null = null
  let voicesCache: {
    userId: string
    at: number
    items: TtsVoice[]
    defaultVoiceId: string | null
  } | null = null

  client.onSessionChange(() => {
    voicesCache = null
  })

  const base = (): Pick<AuthStatusDTO, 'backendUrl' | 'devLoginAvailable'> => ({
    backendUrl: config.baseUrl,
    devLoginAvailable: config.devLoginEmail !== null
  })

  const signedOut = (): AuthStatusDTO => ({
    isAuthenticated: false,
    isConfigured: null,
    userEmail: null,
    displayName: null,
    calendarProvider: null,
    googleConnected: false,
    scopes: [],
    ...base()
  })

  const withError = (status: AuthStatusDTO, error: unknown): AuthStatusDTO => ({
    ...status,
    error: errorCode(error),
    errorMessage: errorMessage(error)
  })

  async function authStatus(): Promise<AuthStatusDTO> {
    const user = client.user
    if (!user) return signedOut()
    try {
      const s = await api.auth.status()
      return {
        isAuthenticated: true,
        isConfigured: s.isConfigured,
        userEmail: user.email,
        displayName: user.displayName,
        calendarProvider: s.calendarProvider,
        googleConnected: s.googleConnected,
        scopes: s.scopes,
        ...base()
      }
    } catch (error) {
      if (!client.isSignedIn) return signedOut() // refresh token rejected while checking
      // Server unreachable: still signed in locally; report what the session knows.
      return withError(
        {
          isAuthenticated: true,
          isConfigured: null,
          userEmail: user.email,
          displayName: user.displayName,
          calendarProvider: user.calendarProvider,
          googleConnected: user.googleConnected,
          scopes: [],
          ...base()
        },
        error
      )
    }
  }

  async function voices(): Promise<{ items: TtsVoice[]; defaultVoiceId: string | null }> {
    const userId = client.user?.id
    if (voicesCache && voicesCache.userId === userId && now() - voicesCache.at < VOICES_TTL_MS)
      return voicesCache
    const list = await api.tts.voices()
    if (userId)
      voicesCache = { userId, at: now(), items: list.items, defaultVoiceId: list.defaultVoiceId }
    return list
  }

  async function checkServer(): Promise<ServerCheckDTO> {
    const startedAt = now()
    try {
      const res = await send(fetch, `${config.baseUrl}/health`, {
        method: 'GET',
        timeoutMs: SERVER_CHECK_TIMEOUT_MS
      })
      await readJson(res) // another program on that address hardly answers with JSON
      return { reachable: true, latencyMs: Math.max(0, now() - startedAt) }
    } catch (error) {
      return {
        reachable: false,
        code: error instanceof ApiError ? error.code : 'BACKEND_UNREACHABLE'
      }
    }
  }

  async function guard<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn()
    } catch (error) {
      throw ipcError(error)
    }
  }

  /**
   * Has `model`, which is on this computer, read the message. Once the user chose it, the message never goes to an online one:
   * a model that cannot answer gives null, and the server falls back to its built-in sentences. Only without a model
   * at all (it is still being downloaded, or was deleted) the choice means nothing yet.
   */
  async function deviceAnswer(
    model: LocalModelId,
    message: DevicePromptInput
  ): Promise<Pick<AgentCommandInput, 'deviceAnswer' | 'deviceModel'>> {
    const deviceModel = localModelName(model)
    try {
      const { request, chat } = await api.agent.devicePrompt({ ...message, deviceModel })
      if (!request) return { deviceAnswer: null, deviceModel }
      const result = await deps.localLlm.ask(model, request)
      if (!result.installed) return {}
      const { answer } = result
      if (!chat || answer?.['intent'] !== 'CHAT') return { deviceAnswer: answer, deviceModel }
      // No command: now the model is asked for what it has to say.
      const reply = await deps.localLlm.talk(model, chat.messages)
      return { deviceAnswer: reply === null ? answer : { ...answer, reply }, deviceModel }
    } catch (error) {
      deps.log?.('[llm] the server gave no request', error)
      return { deviceAnswer: null, deviceModel }
    }
  }

  /** Has `model`, which is on this computer, name the conversations, as long as nothing more urgent needs it. */
  async function titlesOnDevice(
    model: LocalModelId,
    ids: string[]
  ): Promise<ConversationTitle[] | null> {
    const { request } = await api.history.titlesPrompt(ids)
    if (!request) return (await api.history.titles(ids, null)).items
    const result = await deps.localLlm.ask(model, request, { yields: true })
    if (result.installed && result.interrupted) return null
    return (await api.history.titles(ids, result.installed ? result.answer : undefined)).items
  }

  /** The model that answers: the one on this computer, with what keeps it from answering, or the online one. */
  async function modelInUse(local: unknown): Promise<string | null> {
    if (isLocalModel(local)) {
      const state = (await deps.localLlm.status()).find(({ id }) => id === local)?.state
      return localModelName(local) + (state === 'installed' ? '' : ` (${state ?? 'unknown'})`)
    }
    const { enabled, active, keys } = await api.me.llmKeys()
    return (enabled && keys.find(({ provider }) => provider === active)?.model) || null
  }

  async function feedbackDetails(localModel: unknown): Promise<FeedbackDetails> {
    const recent = errors.entries() // before asking for the model, which may fail too
    return {
      appVersion: deps.desktop.info.version,
      system: deps.desktop.system,
      language: getLang(),
      model: await modelInUse(localModel).catch(() => null),
      errors: recent
    }
  }

  async function runAgent(fn: () => Promise<AgentCommandResult>): Promise<AgentCommandResult> {
    if (!client.isSignedIn) return failure('UNAUTHORIZED', describeError('UNAUTHORIZED'))
    try {
      return await fn()
    } catch (error) {
      return failure(errorCode(error), errorMessage(error))
    }
  }

  return errors.watch<IpcHandlers>({
    listConversations: (arg) => guard(() => api.history.list(pageCursor(arg))),
    listConversationMessages: (arg) =>
      guard(() => {
        if (!isRecord(arg)) throw new ApiError(400, 'VALIDATION_ERROR', 'Missing conversation id')
        return api.history.messages(conversationId(arg.id), pageCursor(arg.cursor))
      }),
    deleteConversation: (arg) => guard(() => api.history.remove(conversationId(arg))),
    deleteAllConversations: () => guard(() => api.history.removeAll()),
    nameConversations: (arg) =>
      guard(async () => {
        const { ids, localModel } = isRecord(arg) ? arg : {}
        const named = conversationIds(ids)
        if (isLocalModel(localModel)) return titlesOnDevice(localModel, named)
        return (await api.history.titles(named)).items
      }),
    getUserSettings: () => guard(async () => (await api.me.get()).settings),
    updateUserSettings: (arg) =>
      guard(async () => {
        const patch = settingsPatch(arg)
        const user = client.user
        if (!user) throw new ApiError(401, 'UNAUTHORIZED', 'Not signed in')
        if (typeof patch.ttsVoiceId === 'string') {
          const list = await voices()
          if (!list.items.some((v) => v.id === patch.ttsVoiceId))
            throw new ApiError(400, 'VALIDATION_ERROR', 'This voice is not available')
          if (client.user?.id !== user.id)
            throw new ApiError(401, 'UNAUTHORIZED', 'The session changed')
        }
        const result = await api.me.updateSettings(patch)
        if ('ttsVoiceId' in patch) voicesCache = null
        return result.settings
      }),
    getLlmKeys: () => guard(() => api.me.llmKeys()),
    saveLlmKey: (arg) =>
      guard(async () => {
        const { provider, apiKey: key } = isRecord(arg) ? arg : {}
        const status = await api.me.saveLlmKey(llmProvider(provider), apiKey(key))
        voicesCache = null // Gemini's voices come and go with its key
        return status
      }),
    changeLlmKey: (arg) =>
      guard(() => {
        const { provider, change } = isRecord(arg) ? arg : {}
        return api.me.changeLlmKey(llmProvider(provider), llmKeyChange(change))
      }),
    removeLlmKey: (arg) =>
      guard(async () => {
        const status = await api.me.removeLlmKey(llmProvider(arg))
        voicesCache = null
        return status
      }),
    testLlmKey: (arg) => guard(async () => (await api.me.testLlmKey(llmProvider(arg))).result),
    getLocalLlms: () => deps.localLlm.status(),
    downloadLocalLlm: (arg) => guard(async () => deps.localLlm.download(localModelId(arg))),
    cancelLocalLlmDownload: (arg) =>
      guard(async () => deps.localLlm.cancelDownload(localModelId(arg))),
    removeLocalLlm: (arg) => guard(async () => deps.localLlm.remove(localModelId(arg))),
    testLocalLlm: (arg) =>
      guard(async () => deps.localLlm.test(localModelId(arg), text().localLlmTest)),
    keepLocalLlmReady: (arg) => deps.localLlm.keepReady(isLocalModel(arg) ? arg : null),
    getLocalLlmHardware: () => deps.hardware.check(),
    applyWindowSettings: (arg) =>
      guard(async () => deps.desktop.applyWindowSettings(windowSettings(arg))),
    showWindow: () => guard(async () => deps.desktop.showWindow()),
    getAppInfo: async () => ({ ...deps.desktop.info, serverUrl: config.baseUrl }),
    checkServer: () => checkServer(),
    getFeedbackDetails: (arg) => (shownDetails = feedbackDetails(arg)),
    sendFeedback: (arg) =>
      guard(async () => {
        const { kind, message, withDetails } = feedback(arg)
        const details = withDetails ? await shownDetails : null
        await api.feedback.send({ kind, message, ...(details ? { details } : {}) })
      }),
    exportData: () =>
      guard(async () => {
        const data = await api.me.exportData()
        const day = new Date(now()).toISOString().slice(0, 10)
        return deps.desktop.saveFile(
          `voice-calendar-${day}.json`,
          JSON.stringify(data, null, 2) + '\n'
        )
      }),
    signOutEverywhere: () =>
      guard(async () => {
        await api.auth.logoutAll()
        await client.signOut()
        return signedOut()
      }),
    deleteAccount: () =>
      guard(async () => {
        await api.me.remove()
        await client.signOut()
        return signedOut()
      }),
    setPreferences: (arg) =>
      guard(async () => {
        const { language, wakePhrase } = preferences(arg)
        setLang(language)
        deps.localSpeech.use(language, wakePhrase)
        return { available: deps.localSpeech.isAvailable() }
      }),
    checkWakePhrase: (arg) =>
      guard(async () => {
        const { language, wakePhrase } = preferences(arg)
        return deps.localSpeech.check(language, wakePhrase)
      }),
    async executeCommand(arg) {
      if (!isRecord(arg) || typeof arg['text'] !== 'string') {
        return failure('VALIDATION_ERROR', describeError('VALIDATION_ERROR'))
      }
      const command = arg['text'].trim()
      if (command === '') return failure('VALIDATION_ERROR', text().commandEmpty)
      if (command.length > MAX_COMMAND_CHARS) {
        return failure('PAYLOAD_TOO_LARGE', text().commandTooLong(MAX_COMMAND_CHARS))
      }
      const conversationId = optionalString(arg['conversationId'], 64)
      const timeZone = optionalString(arg['timeZone'], 64)
      const source = arg['source'] === 'voice' ? 'voice' : 'text'
      const choice = choiceIds(arg['choice'])
      const language = arg['language']
      const context: Omit<DevicePromptInput, 'text'> = {
        ...(isLang(language) ? { language } : {}),
        ...(conversationId && UUID.test(conversationId) ? { conversationId } : {}),
        ...(timeZone ? { timeZone } : {})
      }
      // A clicked button says it all.
      const model = isLocalModel(arg['localModel']) && !choice ? arg['localModel'] : null
      return runAgent(async () =>
        api.agent.command({
          text: command,
          source,
          ...context,
          ...(choice ? { choice } : {}),
          ...(model ? await deviceAnswer(model, { text: command, ...context }) : {})
        })
      )
    },

    async confirmAction(arg) {
      if (typeof arg !== 'string' || !ACTION_ID.test(arg))
        return failure('VALIDATION_ERROR', describeError('VALIDATION_ERROR'))
      return runAgent(() => api.agent.confirm(arg))
    },

    async rejectAction(arg) {
      if (typeof arg !== 'string' || !ACTION_ID.test(arg))
        return failure('VALIDATION_ERROR', describeError('VALIDATION_ERROR'))
      return runAgent(() => api.agent.reject(arg))
    },

    getCalendarStatus: () => guard<CalendarStatusDTO>(() => api.calendar.status()),

    listEvents: (arg) =>
      guard<CalendarEventDTO[]>(async () => {
        const q = isRecord(arg) ? arg : {}
        const maxResults =
          typeof q['maxResults'] === 'number' ? Math.trunc(q['maxResults']) : undefined
        const query = optionalString(q['query'], 200)
        const timeMin = optionalString(q['timeMin'], 64)
        const timeMax = optionalString(q['timeMax'], 64)
        const { items } = await api.calendar.list({
          ...(timeMin ? { timeMin } : {}),
          ...(timeMax ? { timeMax } : {}),
          ...(query ? { q: query } : {}),
          ...(maxResults && maxResults >= 1 && maxResults <= 250 ? { maxResults } : {})
        })
        return items
      }),

    updateEvent: (arg) =>
      guard<CalendarEventDTO>(() => {
        const input = isRecord(arg) ? arg : {}
        return api.calendar.update(eventId(input['id']), eventPatch(input['patch']))
      }),

    getAuthStatus: () => authStatus(),

    async signInWithGoogle() {
      signInAbort?.abort() // a new attempt replaces a pending one (e.g. the user closed the browser tab)
      const controller = new AbortController()
      signInAbort = controller
      try {
        await client.signIn(await deps.signInWithGoogle(controller.signal))
        return await authStatus()
      } catch (error) {
        deps.log?.('[auth] Google sign-in failed', error)
        return withError(await authStatus(), error)
      } finally {
        if (signInAbort === controller) signInAbort = null
      }
    },

    async signInDev() {
      const email = config.devLoginEmail
      if (!email)
        return withError(await authStatus(), new ApiError(404, 'DEV_LOGIN_UNAVAILABLE', 'disabled'))
      try {
        await client.signIn(await api.auth.devLogin(email))
        return await authStatus()
      } catch (error) {
        const e =
          error instanceof ApiError && error.status === 404
            ? new ApiError(404, 'DEV_LOGIN_UNAVAILABLE', 'Server has dev login disabled')
            : error
        return withError(await authStatus(), e)
      }
    },

    async cancelSignIn() {
      signInAbort?.abort()
    },

    async signOut() {
      signInAbort?.abort()
      await client.signOut()
      return signedOut()
    },

    async disconnectGoogle() {
      try {
        await api.auth.disconnectGoogle()
        return await authStatus()
      } catch (error) {
        return withError(await authStatus(), error)
      }
    },

    transcribeAudio: (arg) =>
      guard<STTResult>(async () => {
        if (!isRecord(arg) || typeof arg['audioBase64'] !== 'string' || arg['audioBase64'] === '') {
          throw new ApiError(400, 'VALIDATION_ERROR', 'Audio payload is empty')
        }
        if (arg['audioBase64'].length > MAX_AUDIO_BASE64_CHARS) {
          throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Audio is too large')
        }
        const language = arg['language']
        const mimeType = optionalString(arg['mimeType'], 100) ?? 'audio/wav'
        const sampleRate =
          typeof arg['sampleRate'] === 'number' ? Math.trunc(arg['sampleRate']) : undefined
        const interactionId = optionalString(arg['interactionId'], 128)
        deps.localLlm.giveWay() // a command is on its way, and the speech server may run on this computer too
        const r = await api.voice.transcribe({
          audioBase64: arg['audioBase64'],
          mimeType,
          ...(sampleRate && sampleRate >= 8000 && sampleRate <= 192000 ? { sampleRate } : {}),
          ...(isLang(language) ? { language } : {}),
          ...(interactionId && INTERACTION_ID.test(interactionId) ? { interactionId } : {})
        })
        return {
          text: r.text,
          language: r.language,
          provider: r.provider,
          durationMs: r.latencyMs,
          ...(r.audioDurationMs !== undefined ? { audioDurationMs: r.audioDurationMs } : {}),
          ...(r.confidence !== undefined ? { confidence: r.confidence } : {}),
          ...(r.interactionId !== undefined ? { interactionId: r.interactionId } : {})
        }
      }),

    async getLocalSpeechStatus(arg): Promise<LocalSpeechStatusDTO> {
      const available = deps.localSpeech.isAvailable()
      if (available && isRecord(arg) && arg['warmUp'] === true) {
        void deps.localSpeech
          .warmUp()
          .catch((error) => deps.log?.('[stt] the local speech model did not load:', error))
      }
      return { available }
    },

    listenLocally: (arg) =>
      guard(async () => {
        if (!(arg instanceof Float32Array) || arg.length === 0 || arg.length > MAX_LOCAL_SAMPLES) {
          throw new ApiError(400, 'VALIDATION_ERROR', 'Audio payload is invalid')
        }
        return deps.localSpeech.listen(arg)
      }),

    async getSttStatus(): Promise<STTStatusDTO> {
      if (!client.isSignedIn) {
        return {
          activeProviderId: 'none',
          activeProviderName: 'none',
          isCloudAvailable: false
        }
      }
      const s = await guard(() => api.voice.sttStatus())
      return {
        activeProviderId: s.provider ?? 'none',
        activeProviderName: s.provider ?? 'none',
        isCloudAvailable: s.provider !== null && s.available
      }
    },

    piperSynthesize: (arg) =>
      guard<PiperSynthesizeResult>(async () => {
        if (!isRecord(arg) || typeof arg['text'] !== 'string' || arg['text'].trim() === '') {
          throw new ApiError(400, 'VALIDATION_ERROR', 'Synthesis text is empty')
        }
        const rate = typeof arg['rate'] === 'number' && arg['rate'] > 0 ? arg['rate'] : undefined
        const voiceId = optionalString(arg['voiceId'], 100)
        const speakerId = arg['speakerId']
        const language = arg['language']
        const r = await api.tts.synthesize({
          text: arg['text'],
          ...(isLang(language) ? { language } : {}),
          ...(voiceId && VOICE_ID.test(voiceId) ? { voiceId } : {}),
          ...(rate !== undefined && rate !== 1
            ? { lengthScale: Math.min(4, Math.max(0.25, 1 / rate)) }
            : {}),
          ...(Number.isInteger(speakerId) && (speakerId as number) >= 0
            ? { speakerId: speakerId as number }
            : {})
        })
        // Only a reason this app can tell the user about.
        const fallback = TTS_FALLBACKS.find((reason) => reason === r.fallback)
        return {
          audioBase64: r.audioBase64,
          mimeType: r.mimeType,
          sampleRate: r.sampleRate,
          durationMs: r.durationMs,
          voiceId: r.voiceId,
          ...(fallback ? { fallback } : {})
        }
      }),

    async getPiperStatus(): Promise<PiperStatusDTO> {
      const off = (error: string): PiperStatusDTO => ({
        isAvailable: false,
        engineType: 'none',
        activeVoiceId: null,
        activeVoiceName: null,
        voices: [],
        error
      })
      if (!client.isSignedIn) return off('UNAUTHORIZED')
      try {
        const status = await api.tts.status()
        if (!status.available || status.provider === null) return off('TTS_UNAVAILABLE')
        const list = await voices()
        const active = list.items.find((v) => v.id === status.defaultVoiceId)
        return {
          isAvailable: true,
          engineType: status.provider === 'mock' ? 'mock' : 'executable',
          activeVoiceId: status.defaultVoiceId,
          activeVoiceName: active?.name ?? null,
          voices: list.items.map(toPiperVoice),
          error: null
        }
      } catch (error) {
        return off(errorCode(error))
      }
    },

    async getPiperVoices() {
      if (!client.isSignedIn) return []
      return (await guard(() => voices())).items.map(toPiperVoice)
    },

    async setPiperVoice(arg) {
      if (typeof arg !== 'string' || !VOICE_ID.test(arg) || !client.isSignedIn) return false
      try {
        // The server only checks the id's syntax, so make sure the voice exists first.
        if (!(await voices()).items.some((v) => v.id === arg)) return false
        await api.me.updateSettings({ ttsVoiceId: arg })
        voicesCache = null // defaultVoiceId follows the user's setting
        return true
      } catch (error) {
        deps.log?.('[tts] could not save the voice', error)
        return false
      }
    }
  })
}
