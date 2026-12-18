/**
 * Wire DTOs of voice-backend (`/api/v1`), mirrored from voice-backend/docs/openapi.json.
 * Shared by the main process (HTTP client) and the renderer (display), so it must stay free of runtime imports.
 */
import type { LlmProvider } from './llmProviders'

export type Lang = 'vi' | 'en' | 'zh'
export type CalendarProvider = 'google' | 'local'

export interface EventDateTime {
  /** ISO-8601 with offset, expressed in the request's effective time zone. */
  dateTime: string
  /** `YYYY-MM-DD`, only for all-day events (end date is exclusive). */
  date?: string
  timeZone: string
}

/** Google Calendar's event colours, used as the tag of an event. */
export const EVENT_COLORS = [
  'tomato',
  'flamingo',
  'tangerine',
  'banana',
  'sage',
  'basil',
  'peacock',
  'blueberry',
  'lavender',
  'grape',
  'graphite'
] as const
export type EventColor = (typeof EVENT_COLORS)[number]

/** How often an event comes back, when the app can change it. */
export const EVENT_REPEATS = ['daily', 'weekly', 'monthly', 'yearly'] as const
export type EventRepeat = (typeof EVENT_REPEATS)[number]

/** The days of a week, which begins on Monday. */
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type Weekday = (typeof WEEKDAYS)[number]

/** The first to fourth of a weekday in its month, or the last one (-1). */
export const WEEKS_OF_MONTH = [1, 2, 3, 4, -1] as const
export type WeekOfMonth = (typeof WEEKS_OF_MONTH)[number]

/** A repetition with more to it than "every day, week, month or year". */
export interface RepeatRule {
  every: EventRepeat
  /** Every so many of them, 2 to `MAX_REPEAT_INTERVAL`; absent: every one. */
  interval?: number
  /** `weekly`: the days it is on, Monday first; absent: the weekday it starts on. `monthly` with `week`: the one weekday. */
  days?: Weekday[]
  /** `monthly`: on that `days[0]` of the month; absent: on the date it starts on. */
  week?: WeekOfMonth
  /** Its last day (YYYY-MM-DD) ... */
  until?: string
  /** ... or how many times it takes place, 1 to `MAX_REPEAT_COUNT`. Never both. */
  count?: number
}
export const MAX_REPEAT_INTERVAL = 99
export const MAX_REPEAT_COUNT = 730

export type EventShowAs = 'busy' | 'free'

/** Who sees an event besides the user and its guests. */
export const EVENT_VISIBILITIES = ['public', 'private'] as const
export type EventVisibility = (typeof EVENT_VISIBILITIES)[number]

/** What can be answered to an invitation; a guest who has not answered yet has `none`. */
export const INVITATION_ANSWERS = ['yes', 'no', 'maybe'] as const
export type InvitationAnswer = (typeof INVITATION_ANSWERS)[number]
export type GuestResponse = InvitationAnswer | 'none'

export interface EventGuest {
  email: string
  name?: string
  response: GuestResponse
  optional?: true
  organizer?: true
}
/** The most addresses in one change, and the longest one. */
export const MAX_GUESTS_AT_ONCE = 50
export const MAX_EMAIL = 254
/** An address as far as it can be told without writing to it, as the server checks it. */
export const EMAIL_RE =
  /^[^\s@,;:<>()[\]"'\\]+@[^\s@,;:<>()[\]"'\\.]+(?:\.[^\s@,;:<>()[\]"'\\.]+)*\.[^\s@,;:<>()[\]"'\\.]{2,}$/u

/** One occurrence of a repeating event, this one and the later ones, or all of them. */
export const SERIES_SCOPES = ['occurrence', 'following', 'series'] as const
export type SeriesScope = (typeof SERIES_SCOPES)[number]

/** As many notifications as one event can have, e-mails among them, and the earliest one (4 weeks before). */
export const MAX_REMINDERS = 5
export const MAX_REMINDER_MINUTES = 40_320
/** The units a notification is set in ("30 minutes before", "2 days before"). */
export type ReminderUnit = 'minutes' | 'hours' | 'days' | 'weeks'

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
  /** Minutes before the start at which the user is notified; absent: the calendar's default, `[]`: never. */
  reminders?: number[]
  /** Minutes before the start at which Google sends the user an e-mail. */
  emailReminders?: number[]
  /** Absent: once. `custom`: none of the simple ones, see `repeatRule`. */
  repeat?: EventRepeat | 'custom'
  /** The whole rule, when it says more than `repeat`. `custom` without it: a rule the app cannot change. */
  repeatRule?: RepeatRule
  /** Only on one occurrence of a repeating event: the id of the event itself, which stands for all of them. */
  seriesId?: string
  /** The tag; absent: the calendar's own colour. */
  color?: EventColor
  /** Absent: busy. */
  showAs?: EventShowAs
  /** Absent: as the calendar is set. */
  visibility?: EventVisibility
  /** Who is invited, without the user. */
  guests?: EventGuest[]
  /** Only on an event that somebody else invited the user to: what the user answered. */
  myResponse?: GuestResponse
  /** Link of the video call. */
  meetUrl?: string
}

/**
 * `PATCH /calendar/events/:id`, the part the app changes: only the fields given; `null` puts a field back. Google
 * Calendar alone has e-mails, visibility, guests, answers and Google Meet: an event of the app's own calendar is
 * refused with them.
 */
export interface UpdateEventInput {
  summary?: string
  description?: string | null
  location?: string | null
  /** ISO-8601 with offset, or YYYY-MM-DD with `allDay: true`, where the end is exclusive. */
  start?: string
  end?: string
  allDay?: boolean
  /** null: the calendar's default, which also takes the e-mails away. */
  reminders?: number[] | null
  /** `[]`: none. */
  emailReminders?: number[]
  /** null: the event no longer repeats. It never concerns one occurrence alone. */
  repeat?: EventRepeat | RepeatRule | null
  /** null: the calendar's own colour. */
  color?: EventColor | null
  showAs?: EventShowAs
  /** null: as the calendar is set. */
  visibility?: EventVisibility | null
  /** E-mail addresses. */
  addGuests?: string[]
  removeGuests?: string[]
  /** true: it has a Google Meet link; false: it has no video call. */
  meet?: boolean
  /** The user's own answer to an invitation. */
  response?: InvitationAnswer
  /** Google tells the guests about this change by e-mail; absent: it does not. */
  notifyGuests?: boolean
  /** Which occurrences of a repeating event change when the id is the one of an occurrence; absent: only that one. */
  scope?: SeriesScope
}

export interface UserSettings {
  timeZone: string
  language: 'auto' | Lang
  ttsVoiceId: string | null
  requireConfirmation: boolean
  /** Minutes a new event lasts when the user does not say how long. */
  defaultEventMinutes: number
}

/** The user's own API key of one provider; the key itself is never sent back. */
export interface LlmKeyStatus {
  provider: LlmProvider
  configured: boolean
  /** Its last 4 characters. */
  keyHint: string | null
  /** The model asked with this key. */
  model: string
  /** The models to choose from, the default one first. */
  models: string[]
}

export interface LlmKeysStatus {
  /** false: this server reads commands by rules only, whatever keys are saved. */
  enabled: boolean
  /** The provider whose model answers; null without a key. */
  active: LlmProvider | null
  keys: LlmKeyStatus[]
}

/** `PATCH /me/llm-keys/:provider`: another of its models, or this provider from now on. */
export interface LlmKeyChange {
  model?: string
  active?: true
}

/**
 * What asking the model one small question with the saved key showed. `refused`: the provider no longer accepts the key ·
 * `quota`: no allowance or credit is left · `no-model`: the key works, but not with the chosen model · `unavailable`: no
 * answer right now.
 */
export type LlmKeyCheck = 'ok' | 'refused' | 'quota' | 'no-model' | 'unavailable'

export interface CursorPage<T> {
  items: T[]
  nextCursor: string | null
}

/** What a conversation is called. */
export interface ConversationTitle {
  id: string
  title: string
  /**
   * `updatedAt` as it was when a language model last made the title: before the present one, more was said since. null: no
   * model has named it yet. Absent: this server names none.
   */
  titledAt?: string | null
}

export interface ConversationSummary extends ConversationTitle {
  createdAt: string
  updatedAt: string
  lastMessage?: string
}

export interface ConversationMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  /** Of an answer: what it was about, and whether that could be done. */
  intent?: string
  success?: boolean
  events?: CalendarEventDTO[]
  /** The action an answer asks to confirm; of a confirmation or a rejection: the one it settled. */
  pendingActionId?: string
  /** The language model behind an answer. */
  model?: ModelInUse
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
  /** One event itself was asked for (its link, where or when it is): `events` holds it, nothing was changed. */
  | 'SHOW_EVENT'
  | 'CONFIRM_ACTION'
  | 'REJECT_ACTION'
  /** Thanks, greetings, questions about anything else: answered, the calendar was not touched. */
  | 'CHAT'
  | 'UNKNOWN'

export interface PendingActionDTO {
  id: string
  /** `CREATE_EVENT`: a spoken create; `event` is its draft (no id yet). */
  type: 'DELETE_EVENT' | 'UPDATE_EVENT' | 'CREATE_EVENT'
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
  /**
   * What the model on this computer answered to the `LlmRequest` of this message, with its text as `reply` when that was
   * asked for too (`DeviceQuestion.chat`); null: nothing usable. With it, even
   * as null, the server does not send the message to Gemini.
   */
  deviceAnswer?: Record<string, unknown> | null
  /** Name of that model, for the user who asks which one it is. */
  deviceModel?: string
}

/** A message before it is sent as a command. */
export type DevicePromptInput = Pick<
  AgentCommandInput,
  'text' | 'conversationId' | 'timeZone' | 'language' | 'deviceModel'
>

/** What to ask a language model about a message (`POST /agent/device-prompt`). */
export interface LlmRequest {
  system: string
  prompt: string
  /** The answer has to match it. */
  jsonSchema: Record<string, unknown>
}

export interface ChatLine {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** The answer of `POST /agent/device-prompt`. */
export interface DeviceQuestion {
  /** null: the message needs no model. */
  request: LlmRequest | null
  /** To be asked next when the model calls the message `CHAT`: its own answer, in plain words. */
  chat?: { messages: ChatLine[] }
}

/** The language model that read a message. */
export interface ModelInUse {
  /** "Qwen3.5 4B", "gemini-3.8-flash". */
  name: string
  /** It runs on this computer; else it is an online one. */
  onDevice: boolean
}

/** An answer button of a "which event?", a "when?" or an "into what?" question. */
export interface AgentChoiceDTO {
  id: string
  kind: 'event' | 'time' | 'value' | 'cancel'
  /** "Họp với Lan (15:00 - 16:00, Thứ Năm 05/11/2026)", "Ngày mai 09:00", "Trước 10 phút", or "Hủy". */
  label: string
  eventId?: string
  /** `time`: the offered start of the event (ISO instant). */
  start?: string
  /** `value`: the tag it stands for, when the question is about the colour. */
  color?: EventColor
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
  /**
   * The agent asks which event (one button per offered event), when one should start (one per free start), or which
   * colour, notification, repetition or detail it should have (one per value), then "Hủy". Only the latest answer's
   * are valid.
   */
  choices?: AgentChoiceDTO[]
  /** With `choices`: `multiple` ⇒ several events may be picked at once (delete questions). */
  choiceMode?: 'single' | 'multiple'
  /** Absent: the built-in sentences read the message, or a button was clicked. */
  model?: ModelInUse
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

/** Why Piper spoke instead of the Gemini voice the user chose. */
export const TTS_FALLBACKS = ['no-key', 'quota', 'refused', 'unavailable'] as const
export type TtsFallback = (typeof TTS_FALLBACKS)[number]

export interface SynthesizeJson {
  audioBase64: string
  mimeType: 'audio/wav'
  sampleRate: number
  durationMs: number
  voiceId: string
  provider: string
  /** Piper stood in for the chosen Gemini voice; absent: the chosen voice spoke (older servers never send it). */
  fallback?: TtsFallback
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
