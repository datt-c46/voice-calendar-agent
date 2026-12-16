import type {
  AgentChoiceDTO,
  CalendarEventDTO,
  ConversationMessage,
  ModelInUse
} from '../../../shared/backend'
import { describeError } from '../../../shared/errors'
import { questionText } from './choices'
import { formatEventTime } from './eventFormat'
import { messageKind, type MessageKind } from './messageKind'
import { textAroundCards, type TextAroundCards } from './replyText'

export interface ChatMessage {
  id: string
  sender: 'user' | 'assistant'
  text: string
  intent?: string
  /** What the answer is, for its colour and icon; absent for the app's own notices. */
  kind?: MessageKind
  /** A confirmation: the intent of the question it answered. */
  confirmed?: string
  timestamp: string
  events?: CalendarEventDTO[]
  /** `text` without the lines of `events`, as they were in the reply: an event may be edited later. */
  aroundCards?: TextAroundCards
  /** Delete/update waiting for confirmation (backend pendingAction.id). */
  pendingActionId?: string
  /** The pending action was confirmed, rejected or answered by voice/text. */
  actionResolved?: boolean
  /** Answer buttons of a "which event?" question; clickable only while it is the latest message. */
  choices?: AgentChoiceDTO[]
  /** `multiple`: several events can be picked at once (delete questions). */
  choiceMode?: 'single' | 'multiple'
  /** The language model that was asked for this answer. */
  model?: ModelInUse
}

/** The part of a chat message that carries the Xác nhận / Hủy buttons of a pending action. */
export interface PendingActionMessage {
  pendingActionId?: string
  actionResolved?: boolean
}

export interface AgentAnswerSummary {
  intent: string
  /** The answer asks a new question: a pending action to confirm, or "which event?" buttons. */
  opensQuestion: boolean
  /** The pending action whose button was clicked, when the answer came from a button. */
  resolvedActionId?: string
}

/**
 * Hides the Xác nhận / Hủy buttons that can no longer be used once an agent answer arrives:
 * - a new question (pending action or "which event?"): the backend expires every earlier pending action of the
 *   conversation, so all earlier buttons go;
 * - a button click: only the clicked action is settled (another one may still be waiting);
 * - a typed or spoken yes/no: it answers the pending action, so all buttons go.
 * An `ERROR` answer settles nothing, so the user can retry.
 */
export function settlePendingActions<T extends PendingActionMessage>(
  messages: readonly T[],
  answer: AgentAnswerSummary
): T[] {
  const { intent, opensQuestion, resolvedActionId } = answer
  const settlesAll =
    opensQuestion ||
    (resolvedActionId === undefined && (intent === 'CONFIRM_ACTION' || intent === 'REJECT_ACTION'))
  const settles = (m: T): boolean =>
    settlesAll || (intent !== 'ERROR' && m.pendingActionId === resolvedActionId)
  return messages.map((m) =>
    m.pendingActionId && !m.actionResolved && settles(m) ? { ...m, actionResolved: true } : m
  )
}

/**
 * The intent of the question a confirmation answers (`DELETE_EVENT`, `UPDATE_EVENT`…): the one whose button was
 * clicked, otherwise the latest one still waiting. undefined when no question waits.
 */
export function pendingIntent<T extends PendingActionMessage & { intent?: string }>(
  messages: readonly T[],
  resolvedActionId?: string
): string | undefined {
  const waiting = messages.filter((m) => m.pendingActionId && !m.actionResolved)
  const asked =
    resolvedActionId === undefined
      ? waiting.at(-1)
      : messages.find((m) => m.pendingActionId === resolvedActionId)
  return asked?.intent
}

/** An answer of the agent, as it comes or as the history keeps it. */
export interface ThreadAnswer {
  id: string
  text: string
  timestamp: string
  intent: string
  success: boolean
  events?: CalendarEventDTO[]
  /** The action it asks to confirm. */
  pendingActionId?: string
  /** The action it settles, when that is known (a clicked button, or the history). */
  resolvedActionId?: string
  choices?: AgentChoiceDTO[]
  choiceMode?: 'single' | 'multiple'
  /** It asked to choose, but its buttons are not known any more. */
  asked?: boolean
  model?: ModelInUse
}

/** Adds an answer to the thread and takes away the buttons that it settles. */
export function withAnswer(messages: readonly ChatMessage[], answer: ThreadAnswer): ChatMessage[] {
  const { id, text, timestamp, intent, success, events, pendingActionId, resolvedActionId } = answer
  const choices = answer.choices?.length ? answer.choices : undefined
  const opensQuestion =
    pendingActionId !== undefined || choices !== undefined || answer.asked === true
  const confirmed =
    intent === 'CONFIRM_ACTION' ? pendingIntent(messages, resolvedActionId) : undefined
  return [
    ...settlePendingActions(messages, { intent, opensQuestion, resolvedActionId }),
    {
      id,
      sender: 'assistant',
      text,
      intent,
      kind: messageKind({ intent, success, asks: opensQuestion, confirmed }),
      ...(confirmed ? { confirmed } : {}),
      timestamp,
      ...(events ? { events, aroundCards: textAroundCards(text, events) } : {}),
      ...(pendingActionId ? { pendingActionId } : {}),
      ...(choices ? { choices, choiceMode: answer.choiceMode ?? 'single' } : {}),
      ...(answer.model ? { model: answer.model } : {})
    }
  ]
}

/** How long the server takes a confirmation, unless it is set up otherwise (PENDING_ACTION_TTL_SECONDS). */
const CONFIRMABLE_MS = 5 * 60_000

/** When a message was sent: the time of day, with the date unless that was today. */
function sentAt(iso: string, now: number): string {
  const at = formatEventTime(iso)
  return new Date(iso).toDateString() === new Date(now).toDateString() ? at.split(' • ')[0] : at
}

/**
 * The messages of a conversation that is opened again, as the chat showed them. A question that can still be confirmed
 * has its buttons. One that asked "which event?" has not (the server does not keep them): its numbered lines name the
 * events, and "số 2" answers it.
 */
export function restoredThread(stored: readonly ConversationMessage[], now: number): ChatMessage[] {
  let messages: ChatMessage[] = []
  const confirmable = new Set<string>()
  for (const message of stored) {
    const { id, content: text, createdAt, intent = 'CHAT', success = true } = message
    const timestamp = sentAt(createdAt, now)
    if (message.role === 'user') {
      messages.push({ id, sender: 'user', text, timestamp })
      continue
    }
    const decision = intent === 'CONFIRM_ACTION' || intent === 'REJECT_ACTION'
    const asked = !success && questionText(text).question !== text
    messages = withAnswer(messages, {
      id,
      text,
      timestamp,
      intent,
      success,
      events: asked ? undefined : message.events,
      pendingActionId: decision ? undefined : message.pendingActionId,
      resolvedActionId: decision ? message.pendingActionId : undefined,
      asked,
      model: message.model
    })
    if (now - Date.parse(createdAt) < CONFIRMABLE_MS) confirmable.add(id)
  }
  return messages.map((m) =>
    m.pendingActionId && !confirmable.has(m.id) ? { ...m, actionResolved: true } : m
  )
}

type EventOf<T extends { events?: unknown[] }> = NonNullable<T['events']>[number]

/** Shows every event of the thread as `current` gives it; a message none of whose events changes stays as it is. */
export function withChangedEvents<T extends { events?: unknown[] }>(
  messages: readonly T[],
  current: (shown: EventOf<T>) => EventOf<T>
): T[] {
  return messages.map((m) => {
    const events = m.events?.map((event) => current(event as EventOf<T>))
    return events?.some((event, i) => event !== m.events?.[i]) ? { ...m, events } : m
  })
}

/**
 * The note shown after the session ends without the user signing out (refresh token expired or revoked, account
 * deleted on another device): clearing the chat must not leave the user without a reason.
 */
export function sessionEndedNotice(
  previousAccount: string | null,
  signedIn: boolean,
  userSignedOut: boolean
): string | undefined {
  return previousAccount !== null && !signedIn && !userSignedOut
    ? describeError('UNAUTHORIZED')
    : undefined
}
