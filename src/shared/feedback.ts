import type { Lang } from './backend'

export const FEEDBACK_KINDS = ['idea', 'bug'] as const
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]

/** The server takes no more either. */
export const FEEDBACK_MAX_LENGTH = 4000

/** What is added to a report when the user agrees: never a chat message, an event or a key. */
export interface FeedbackDetails {
  appVersion: string
  /** The operating system and its version. */
  system: string
  language: Lang
  /** The language model that answers; null: none, or it is not known. */
  model: string | null
  /** What went wrong last, the newest first. */
  errors: Array<{ at: string; action: string; code: string }>
}

export interface FeedbackRequest {
  kind: FeedbackKind
  message: string
  /** Adds what `getFeedbackDetails` gave last, which is what the user saw. */
  withDetails: boolean
}

export const isFeedbackKind = (value: unknown): value is FeedbackKind =>
  FEEDBACK_KINDS.some((kind) => kind === value)
