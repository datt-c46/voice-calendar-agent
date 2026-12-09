/**
 * Wire DTOs of voice-backend (`/api/v1`), mirrored from voice-backend/docs/openapi.json.
 * Shared by the main process (HTTP client) and the renderer (display), so it must stay free of runtime imports.
 */

export type Lang = 'vi' | 'en'
export type CalendarProvider = 'google' | 'local'

export interface EventDateTime {
  /** ISO-8601 with offset, expressed in the request's effective time zone. */
  dateTime: string
  /** `YYYY-MM-DD`, only for all-day events (end date is exclusive). */
  date?: string
  timeZone: string
}

export interface CalendarEventDTO {
  id: string
  summary: string
  description?: string
  location?: string
  start: EventDateTime
  end: EventDateTime
  allDay: boolean
  status: 'confirmed' | 'tentative' | 'cancelled'
  htmlLink?: string
  provider: CalendarProvider
}

export interface UserSettings {
  timeZone: string
  language: 'auto' | Lang
  ttsVoiceId: string | null
  requireConfirmation: boolean
}

export interface CursorPage<T> {
  items: T[]
  nextCursor: string | null
}

export interface ConversationSummary {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  lastMessage?: string
}

export interface ConversationMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  events?: CalendarEventDTO[]
}

export interface UserDTO {
  id: string
  email: string
  displayName: string | null
  avatarUrl: string | null
  calendarProvider: CalendarProvider
  googleConnected: boolean
  settings: UserSettings
  createdAt: string
}

export interface TokenResponse {
  accessToken: string
  tokenType: 'Bearer'
  /** Seconds. */
  expiresIn: number
  refreshToken: string
  /** Seconds. */
  refreshExpiresIn: number
  user: UserDTO
}

export interface BackendAuthStatus {
  isAuthenticated: boolean
  isConfigured: boolean
  userEmail: string | null
  scopes: string[]
  calendarProvider: CalendarProvider
  googleConnected: boolean
}

export interface CalendarStatusDTO {
  mode: CalendarProvider
  connected: boolean
  userEmail?: string
  timeZone: string
  reauthRequired?: boolean
}

export type IntentType =
  | 'LIST_EVENTS'
  | 'CREATE_EVENT'
  | 'UPDATE_EVENT'
  | 'DELETE_EVENT'
  | 'CHECK_AVAILABILITY'
  | 'CONFIRM_ACTION'
  | 'REJECT_ACTION'
  | 'UNKNOWN'

export interface PendingActionDTO {
  id: string
  type: 'DELETE_EVENT' | 'UPDATE_EVENT'
  eventId: string
  eventSummary: string
  event: CalendarEventDTO
  proposed?: { summary?: string; start?: string; end?: string }
  expiresAt: string
  status?: 'pending' | 'confirmed' | 'rejected' | 'expired'
  /** A delete of several events at once: all of them (`event` / `eventId` are the first). */
  events?: CalendarEventDTO[]
}

export interface AgentCommandInput {
  text: string
  source?: 'text' | 'voice'
  conversationId?: string
  timeZone?: string
  language?: Lang
  /**
   * Id of a clicked `choices` button of the previous answer (`<12 hex>-<n>` or `<12 hex>-cancel`); several ids when
   * its `choiceMode` is `multiple`.
   */
  choice?: string | string[]
}

/** An answer button of a "which event?" question. */
export interface AgentChoiceDTO {
  id: string
  kind: 'event' | 'cancel'
  /** "Họp với Lan (15:00 - 16:00, Thứ Năm 05/11/2026)", or "Hủy". */
  label: string
  eventId?: string
}

export interface AgentCommandResponse {
  success: boolean
  /** The full written reply, shown in the chat. */
  message: string
  /** The same reply shortened for listening (relative days, start times only, at most 3 events): read this aloud. */
  speech: string
  intent: IntentType | 'ERROR'
  language: Lang
  events?: CalendarEventDTO[]
  requiresConfirmation?: boolean
  pendingAction?: PendingActionDTO
  /** The agent asks which event: one button per offered event, then "Hủy". Only the latest answer's are valid. */
  choices?: AgentChoiceDTO[]
  /** With `choices`: `multiple` ⇒ several events may be picked at once (delete questions). */
  choiceMode?: 'single' | 'multiple'
  conversationId: string
  messageId: string
  error?: { code: string }
}

export interface SttResult {
  text: string
  language: Lang
  provider: string
  latencyMs: number
  audioDurationMs?: number
  confidence?: number
  interactionId?: string
}

export interface SttStatus {
  provider: string | null
  available: boolean
}

export interface SynthesizeJson {
  audioBase64: string
  mimeType: 'audio/wav'
  sampleRate: number
  durationMs: number
  voiceId: string
  provider: string
}

export interface TtsVoice {
  id: string
  name: string
  lang: string
  quality?: string
  sampleRate?: number
  isDefault: boolean
  numSpeakers?: number
}

export interface TtsVoiceList {
  items: TtsVoice[]
  defaultVoiceId: string | null
}

export interface TtsStatus {
  provider: string | null
  available: boolean
  voiceCount: number
  defaultVoiceId: string | null
}

export interface ErrorEnvelope {
  error: { code: string; message: string; details?: unknown; requestId: string }
}
