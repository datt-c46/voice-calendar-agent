import type { Outcome } from '../../hooks/useAction'

/** Changes to the account that the whole app has to follow; each resolves to why it failed, or null. */
export interface AccountActions {
  connectGoogle: () => Promise<string | null>
  cancelConnect: () => void
  disconnectGoogle: () => Promise<string | null>
  signOut: () => Promise<string | null>
  signOutEverywhere: () => Promise<string | null>
  deleteAccount: () => Promise<string | null>
  /** The whole conversation history was deleted. */
  historyDeleted: () => void
}

/** What a row says about such a change; one that worked shows by itself. */
export const failure = (reason: string | null): Outcome =>
  reason === null ? null : { ok: false, text: reason }
