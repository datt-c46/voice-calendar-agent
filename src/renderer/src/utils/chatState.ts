import { describeError } from '../../../shared/errors'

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
