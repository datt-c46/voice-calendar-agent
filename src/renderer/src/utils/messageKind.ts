/**
 * What an answer of the assistant is, at a glance: each kind has its own colour and icon in the chat.
 * `question`: it waits for an answer or a confirmation · `answered`: it no longer does · `attention`: it could not be
 * done as asked.
 */
export type MessageKind =
  | 'created'
  | 'updated'
  | 'deleted'
  | 'list'
  | 'availability'
  | 'question'
  | 'answered'
  | 'attention'
  | 'done'
  | 'cancelled'
  | 'chat'
  | 'problem'

export interface AnswerLook {
  intent: string
  success: boolean
  /** The answer comes with buttons: a pending action to confirm, or choices to pick from. */
  asks: boolean
  /** A confirmation: the intent of the question it answers (`DELETE_EVENT`…), when known. */
  confirmed?: string
}

const DONE: Readonly<Record<string, MessageKind>> = {
  CREATE_EVENT: 'created',
  UPDATE_EVENT: 'updated',
  DELETE_EVENT: 'deleted',
  LIST_EVENTS: 'list',
  SHOW_EVENT: 'list',
  CHECK_AVAILABILITY: 'availability'
}

export function messageKind({ intent, success, asks, confirmed }: AnswerLook): MessageKind {
  if (intent === 'ERROR' || intent === 'UNKNOWN') return 'problem'
  if (asks) return 'question'
  if (intent === 'REJECT_ACTION') return 'cancelled'
  if (intent === 'CHAT') return 'chat'
  if (!success) return 'attention'
  if (intent === 'CONFIRM_ACTION') return (confirmed && DONE[confirmed]) || 'done'
  return DONE[intent] ?? 'chat'
}

/**
 * The kind to draw now: a question that can no longer be answered (it was, or a newer message took its place) stops
 * asking for attention.
 */
export function shownKind(kind: MessageKind, waits: boolean): MessageKind {
  return kind === 'question' && !waits ? 'answered' : kind
}

/** An answer after which the calendar may hold something else than before. */
export function changesCalendar(answer: { intent: string; success: boolean }): boolean {
  return (
    answer.success &&
    ['CREATE_EVENT', 'UPDATE_EVENT', 'DELETE_EVENT', 'CONFIRM_ACTION'].includes(answer.intent)
  )
}
