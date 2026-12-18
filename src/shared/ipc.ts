/**
 * Contract between the renderer (`window.api`) and the main process. Type-only (no runtime code) except the channel
 * table, so both the preload bundle and the renderer can import it.
 *
 * The renderer never sees backend tokens: every call goes renderer → IPC → main → voice-backend.
 */
import type {
  AgentCommandResponse,
  CalendarEventDTO,
  CalendarProvider,
  CalendarStatusDTO,
  Lang,
  UserSettings,
  ConversationMessage,
  ConversationSummary,
  ConversationTitle,
  CursorPage,
  LlmKeyChange,
  LlmKeyCheck,
  LlmKeysStatus,
  TtsFallback,
  UpdateEventInput
} from './backend'
import type { FeedbackDetails, FeedbackRequest } from './feedback'
import type { LlmProvider } from './llmProviders'
import type { LocalHardware, LocalModelId } from './localModels'
import type { WakePhraseProblem } from './wakePhrase'

export type { CalendarEventDTO, CalendarStatusDTO, PendingActionDTO } from './backend'

export const IPC = {
  listConversations: 'history:list',
  listConversationMessages: 'history:messages',
  deleteConversation: 'history:delete',
  deleteAllConversations: 'history:delete-all',
  nameConversations: 'history:name',
  getUserSettings: 'settings:get',
  updateUserSettings: 'settings:update',
  getLlmKeys: 'settings:llm-keys',
  saveLlmKey: 'settings:save-llm-key',
  changeLlmKey: 'settings:change-llm-key',
  removeLlmKey: 'settings:remove-llm-key',
  testLlmKey: 'settings:test-llm-key',
  getLocalLlms: 'llm:status',
  downloadLocalLlm: 'llm:download',
  cancelLocalLlmDownload: 'llm:cancel-download',
  removeLocalLlm: 'llm:remove',
  testLocalLlm: 'llm:test',
  keepLocalLlmReady: 'llm:keep-ready',
  getLocalLlmHardware: 'llm:hardware',
  setPreferences: 'app:set-preferences',
  applyWindowSettings: 'app:window-settings',
  showWindow: 'app:show-window',
  getAppInfo: 'app:info',
  checkServer: 'app:check-server',
  getFeedbackDetails: 'feedback:details',
  sendFeedback: 'feedback:send',
  checkWakePhrase: 'stt:check-wake-phrase',
  executeCommand: 'agent:execute-command',
  confirmAction: 'agent:confirm-action',
  rejectAction: 'agent:reject-action',
  getCalendarStatus: 'calendar:get-status',
  listEvents: 'calendar:list-events',
  updateEvent: 'calendar:update-event',
  getAuthStatus: 'auth:get-status',
  signInWithGoogle: 'auth:sign-in-google',
  signInDev: 'auth:sign-in-dev',
  cancelSignIn: 'auth:cancel-sign-in',
  signOut: 'auth:sign-out',
  disconnectGoogle: 'auth:disconnect-google',
  signOutEverywhere: 'auth:sign-out-everywhere',
  exportData: 'account:export',
  deleteAccount: 'account:delete',
  transcribeAudio: 'stt:transcribe',
  getLocalSpeechStatus: 'stt:local-status',
  listenLocally: 'stt:listen-locally',
  getSttStatus: 'stt:get-status',
  piperSynthesize: 'tts:piper:synthesize',
  getPiperStatus: 'tts:piper:get-status',
  getPiperVoices: 'tts:piper:get-voices',
  setPiperVoice: 'tts:piper:set-voice'
} as const

/** Main → renderer push: the auth state changed (sign-in, sign-out, session expired). */
export const AUTH_CHANGED_EVENT = 'auth:changed'

/** Main → renderer push: the system-wide shortcut was pressed. */
export const SHORTCUT_EVENT = 'app:shortcut'

export interface AgentCommandRequest {
  text: string
  /** Send back the `conversationId` of the previous answer to continue the dialog (e.g. answering "có"). */
  conversationId?: string
  timeZone?: string
  source?: 'text' | 'voice'
  /** Language of the answer. */
  language?: Lang
  /** Id(s) of the picked answer buttons (`AgentChoiceDTO.id`) of the previous answer. */
  choice?: string | string[]
  /** Let this small model on the computer read the message instead of an online one. */
  localModel?: LocalModelId
}

/** Conversations that are to be named after what was said in them. */
export interface NameConversationsRequest {
  /** At most `MAX_TITLES_AT_ONCE`. */
  ids: string[]
  /** Let this small model on the computer name them instead of an online one. */
  localModel?: LocalModelId
}

/** The server takes no more ids in one request. */
export const MAX_TITLES_AT_ONCE = 20

/** Why the last download of the model ended early; `outdated`: Ollama is too old for it. */
export type LocalLlmProblem = 'disk-full' | 'outdated' | 'download-failed'

/** A language model for this computer. */
export interface LocalLlmStatusDTO {
  id: LocalModelId
  /** `no-runtime`: Ollama, which runs the models, is not installed or not running. */
  state: 'no-runtime' | 'not-installed' | 'downloading' | 'installed'
  /** Name of the model. */
  model: string
  /** Size of the download. */
  bytes: number
  /** While downloading, 0 to 100. */
  percent?: number
  /** The download brings Ollama too, of this size: the computer has none, and the app gets it first. */
  runtimeBytes?: number
  /** Once installed: `loaded` answers at once, `empty` is read from the disk by the next question. */
  memory?: 'loaded' | 'loading' | 'empty'
  problem?: LocalLlmProblem
}

/** What a try of the model on this computer gave. */
export type LocalLlmTestDTO =
  /** Its own words, and how long they took (with the time to read the model into memory when it was not there). */
  | { ok: true; reply: string; milliseconds: number }
  | { ok: false; reason: 'no-runtime' | 'not-installed' | 'no-answer' }

/**
 * Backend `AgentCommandResponse`. When the request never reached the agent (network down, signed out, rate limited…)
 * main synthesizes `{ success: false, intent: 'ERROR', error: { code } }` without conversation ids or `speech`.
 */
export type AgentCommandResult = Omit<
  AgentCommandResponse,
  'conversationId' | 'messageId' | 'speech'
> & {
  conversationId?: string
  messageId?: string
  speech?: string
}

export interface EventQuery {
  /** ISO-8601 with offset. */
  timeMin?: string
  timeMax?: string
  query?: string
  maxResults?: number
}

export interface AuthStatusDTO {
  /** A voice-backend session exists (signed in with Google or the dev login). */
  isAuthenticated: boolean
  /** Server has Google OAuth configured; `null` = unknown (only reported to signed-in users). */
  isConfigured: boolean | null
  userEmail: string | null
  displayName: string | null
  calendarProvider: CalendarProvider | null
  googleConnected: boolean
  scopes: string[]
  /** `VOICE_BACKEND_DEV_EMAIL` is set: offer the development sign-in (works only if the server enables it). */
  devLoginAvailable: boolean
  backendUrl: string
  /** Error code of the action that produced this status (e.g. `access_denied`, `GOOGLE_NOT_CONFIGURED`). */
  error?: string
  errorMessage?: string
}

export interface TranscribeAudioRequest {
  audioBase64: string
  mimeType?: string
  sampleRate?: number
  /** The language spoken: the one chosen in Settings. */
  language?: Lang
  interactionId?: string
}

export interface STTResult {
  text: string
  language?: Lang
  provider?: string
  /** STT latency in ms (backend `latencyMs`). */
  durationMs?: number
  audioDurationMs?: number
  confidence?: number
  interactionId?: string
}

export interface STTStatusDTO {
  activeProviderId: string
  activeProviderName: string
  isCloudAvailable: boolean
}

/** Choices kept by the renderer that the main process works with. */
export interface AppPreferences {
  language: Lang
  wakePhrase: string
}

/** System-wide shortcuts to choose from, as Electron accelerators. */
export const SHORTCUTS = [
  'CommandOrControl+Shift+Space',
  'CommandOrControl+Alt+Space',
  'CommandOrControl+Alt+L'
] as const
export type Shortcut = (typeof SHORTCUTS)[number]

/** Percent of the normal size. */
export const TEXT_SIZES = [90, 100, 115, 130] as const
export type TextSize = (typeof TEXT_SIZES)[number]

/** What only the main process can do to the window. */
export interface WindowSettings {
  textSize: TextSize
  alwaysOnTop: boolean
  /** Starts and stops listening from any application; null: none. */
  shortcut: Shortcut | null
}

export interface WindowSettingsResult {
  /** False when another application already uses the shortcut. */
  shortcutActive: boolean
}

export interface AppInfoDTO {
  version: string
  serverUrl: string
  /** Staying on top and system-wide shortcuts do not work in a Wayland session. */
  windowControls: boolean
}

export type ServerCheckDTO =
  { reachable: true; latencyMs: number } | { reachable: false; code: string }

export interface LocalSpeechStatusDTO {
  /** The on-device model of the chosen language is installed (`pnpm stt:model`). */
  available: boolean
}

/** What the on-device model heard; the audio stayed on this machine. */
export interface LocalSpeechResult {
  /** The wake phrase was said. */
  wake: boolean
  /** Something was said apart from the wake phrase. */
  command: boolean
  /** That command in words, when the on-device model is sure of them; null ⇒ only the server can tell. */
  text: string | null
  /** Sample index where the command starts in the audio. */
  startSample: number
}

export interface PiperSynthesizeRequest {
  text: string
  /** Language of the text. */
  language?: Lang
  voiceId?: string
  speakerId?: number
  /** Speaking-rate factor (> 1 is faster), sent as `lengthScale = 1 / rate`; Gemini's voices ignore it. */
  rate?: number
}

export interface PiperSynthesizeResult {
  audioBase64: string
  mimeType: string
  sampleRate: number
  durationMs: number
  voiceId: string
  /** Why Piper spoke instead of the chosen Gemini voice; absent: the chosen voice spoke. */
  fallback?: TtsFallback
}

export interface PiperVoiceModelInfo {
  id: string
  name: string
  lang: string
  sampleRate?: number
  numSpeakers?: number
  quality?: string
  isDefault?: boolean
}

export interface PiperStatusDTO {
  isAvailable: boolean
  engineType: 'executable' | 'mock' | 'none'
  activeVoiceId: string | null
  activeVoiceName: string | null
  voices: PiperVoiceModelInfo[]
  error: string | null
}

export interface CalendarAgentAPI {
  listConversations: (cursor?: string) => Promise<CursorPage<ConversationSummary>>
  listConversationMessages: (page: {
    id: string
    cursor?: string
  }) => Promise<CursorPage<ConversationMessage>>
  deleteConversation: (id: string) => Promise<void>
  deleteAllConversations: () => Promise<void>
  /** Their titles from now on; null: the model on this computer was needed for something else, so ask again later. */
  nameConversations: (request: NameConversationsRequest) => Promise<ConversationTitle[] | null>
  getUserSettings: () => Promise<UserSettings>
  updateUserSettings: (patch: Partial<UserSettings>) => Promise<UserSettings>
  getLlmKeys: () => Promise<LlmKeysStatus>
  /**
   * The server checks the key with its provider first; a rejected one throws `INVALID_API_KEY` and is not saved. A
   * saved one is used from now on.
   */
  saveLlmKey: (provider: LlmProvider, apiKey: string) => Promise<LlmKeysStatus>
  changeLlmKey: (provider: LlmProvider, change: LlmKeyChange) => Promise<LlmKeysStatus>
  /** When it was the one in use, the key used before takes over. */
  removeLlmKey: (provider: LlmProvider) => Promise<LlmKeysStatus>
  /** Tries the saved key and its model the way commands use them. */
  testLlmKey: (provider: LlmProvider) => Promise<LlmKeyCheck>
  /** Each model of `LOCAL_MODELS`, in that order; so do the three after it. */
  getLocalLlms: () => Promise<LocalLlmStatusDTO[]>
  /** Starts the download and answers at once; `getLocalLlms` tells how far it is. */
  downloadLocalLlm: (id: LocalModelId) => Promise<LocalLlmStatusDTO[]>
  cancelLocalLlmDownload: (id: LocalModelId) => Promise<LocalLlmStatusDTO[]>
  removeLocalLlm: (id: LocalModelId) => Promise<LocalLlmStatusDTO[]>
  testLocalLlm: (id: LocalModelId) => Promise<LocalLlmTestDTO>
  /** This model is read into memory now and stays there, any other one may go; null: all of them may. */
  keepLocalLlmReady: (id: LocalModelId | null) => Promise<void>
  /** What this computer has for the models on it: read once per session; null where it could not be read. */
  getLocalLlmHardware: () => Promise<LocalHardware>
  /** Language and wake phrase from now on. */
  setPreferences: (preferences: AppPreferences) => Promise<LocalSpeechStatusDTO>
  applyWindowSettings: (settings: WindowSettings) => Promise<WindowSettingsResult>
  /** Brings the window to the front, also when it is minimized. */
  showWindow: () => Promise<void>
  getAppInfo: () => Promise<AppInfoDTO>
  checkServer: () => Promise<ServerCheckDTO>
  /** `localModel`: the model on this computer, when it is the one that answers. */
  getFeedbackDetails: (localModel: LocalModelId | null) => Promise<FeedbackDetails>
  /** Sends an idea or a problem report to the team. */
  sendFeedback: (request: FeedbackRequest) => Promise<void>
  /** Why the phrase cannot wake the assistant; null when it can. */
  checkWakePhrase: (preferences: AppPreferences) => Promise<WakePhraseProblem | null>
  executeCommand: (request: AgentCommandRequest) => Promise<AgentCommandResult>
  confirmAction: (actionId: string) => Promise<AgentCommandResult>
  rejectAction: (actionId: string) => Promise<AgentCommandResult>
  getCalendarStatus: () => Promise<CalendarStatusDTO>
  listEvents: (query?: EventQuery) => Promise<CalendarEventDTO[]>
  /** Changes the details of an event (title, place, notifications, repeat, tag, busy or free, description). */
  updateEvent: (id: string, patch: UpdateEventInput) => Promise<CalendarEventDTO>
  getAuthStatus: () => Promise<AuthStatusDTO>
  signInWithGoogle: () => Promise<AuthStatusDTO>
  signInDev: () => Promise<AuthStatusDTO>
  cancelSignIn: () => Promise<void>
  signOut: () => Promise<AuthStatusDTO>
  disconnectGoogle: () => Promise<AuthStatusDTO>
  /** Ends the sessions on every device, this one included. */
  signOutEverywhere: () => Promise<AuthStatusDTO>
  /** Asks where to save a copy of the user's data; false when the user changed their mind. */
  exportData: () => Promise<boolean>
  /** Deletes the account with all its data and signs out. */
  deleteAccount: () => Promise<AuthStatusDTO>
  onAuthChanged: (listener: (status: AuthStatusDTO) => void) => () => void
  onShortcut: (listener: () => void) => () => void
  transcribeAudio: (request: TranscribeAudioRequest) => Promise<STTResult>
  getSttStatus: () => Promise<STTStatusDTO>
  /** `warmUp` also starts loading the model, so the first words are not kept waiting. */
  getLocalSpeechStatus: (request?: { warmUp?: boolean }) => Promise<LocalSpeechStatusDTO>
  /** 16 kHz mono samples. Runs on this machine only, signed in or not. */
  listenLocally: (samples: Float32Array) => Promise<LocalSpeechResult>
  piperSynthesize: (request: PiperSynthesizeRequest) => Promise<PiperSynthesizeResult>
  getPiperStatus: () => Promise<PiperStatusDTO>
  getPiperVoices: () => Promise<PiperVoiceModelInfo[]>
  setPiperVoice: (voiceId: string) => Promise<boolean>
}
