import type {
  CalendarEventDTO,
  ConversationMessage,
  ConversationSummary,
  ConversationTitle,
  CursorPage,
  EventDateTime
} from '../../../shared/backend'
import { text } from '../../../shared/i18n'
import type { NameConversationsRequest } from '../../../shared/ipc'

/** What the server sent is checked before it is shown: an older or newer one may answer something else. */
type Guard<T> = (value: unknown) => value is T

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isOptionalText = (value: unknown): boolean => value === undefined || typeof value === 'string'

const isEventTime = (value: unknown): value is EventDateTime =>
  isRecord(value) &&
  typeof value.dateTime === 'string' &&
  typeof value.timeZone === 'string' &&
  isOptionalText(value.date)

const isEvent = (value: unknown): value is CalendarEventDTO =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  typeof value.summary === 'string' &&
  typeof value.allDay === 'boolean' &&
  isEventTime(value.start) &&
  isEventTime(value.end) &&
  isOptionalText(value.description) &&
  isOptionalText(value.location) &&
  isOptionalText(value.htmlLink) &&
  (value.provider === 'google' || value.provider === 'local') &&
  (value.status === 'confirmed' || value.status === 'tentative' || value.status === 'cancelled')

const isTitle = (value: unknown): value is ConversationTitle =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  value.id.length > 0 &&
  typeof value.title === 'string' &&
  (value.titledAt === null || isOptionalText(value.titledAt))

const isSummary = (value: unknown): value is ConversationSummary =>
  isRecord(value) &&
  isTitle(value) &&
  typeof value.createdAt === 'string' &&
  typeof value.updatedAt === 'string' &&
  isOptionalText(value.lastMessage)

const isMessage = (value: unknown): value is ConversationMessage =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  value.id.length > 0 &&
  (value.role === 'user' || value.role === 'assistant') &&
  typeof value.content === 'string' &&
  typeof value.createdAt === 'string' &&
  isOptionalText(value.intent) &&
  (value.success === undefined || typeof value.success === 'boolean') &&
  isOptionalText(value.pendingActionId) &&
  (value.events === undefined || (Array.isArray(value.events) && value.events.every(isEvent)))

const unexpected = (): Error => new Error('Unexpected answer of the server')

/** The page, or an error when it is not one; a page that leads back to itself would never end. */
function checkedPage<T>(value: unknown, isItem: Guard<T>, cursor?: string): CursorPage<T> {
  if (isRecord(value) && Array.isArray(value.items) && value.items.every(isItem)) {
    const { items, nextCursor } = value
    if (nextCursor === null) return { items, nextCursor }
    if (typeof nextCursor === 'string' && nextCursor !== '' && nextCursor !== cursor)
      return { items, nextCursor }
  }
  throw unexpected()
}

export type ConversationPage = CursorPage<ConversationSummary>

export async function readConversations(cursor?: string): Promise<ConversationPage> {
  return checkedPage(await window.api.listConversations(cursor), isSummary, cursor)
}

/** Every message of a conversation, the oldest first. */
export async function readMessages(id: string): Promise<ConversationMessage[]> {
  const messages: ConversationMessage[] = []
  let cursor: string | undefined
  do {
    const answer = await window.api.listConversationMessages(cursor ? { id, cursor } : { id })
    const page = checkedPage(answer, isMessage, cursor)
    messages.push(...page.items)
    cursor = page.nextCursor ?? undefined
  } while (cursor)
  return messages
}

/** The titles from now on; null: the model on this computer had no time for it. */
export async function readTitles(
  request: NameConversationsRequest
): Promise<ConversationTitle[] | null> {
  const titles: unknown = await window.api.nameConversations(request)
  if (titles === null || (Array.isArray(titles) && titles.every(isTitle))) return titles
  throw unexpected()
}

/** Some got other names; their order and times stay. */
export function withTitles(
  known: ConversationPage,
  titles: readonly ConversationTitle[]
): ConversationPage {
  const named = new Map(titles.map((title) => [title.id, title]))
  return { ...known, items: known.items.map((item) => ({ ...item, ...named.get(item.id) })) }
}

/**
 * The newest conversations were read again. Those below them stay as they were known, as long as the last one of the
 * page shows that nothing is missing in between.
 */
export function withNewestPage(
  known: ConversationPage | null,
  page: ConversationPage
): ConversationPage {
  const last = page.items.at(-1)
  if (!known || !last || page.nextCursor === null) return page
  const joint = known.items.findIndex(
    ({ id, updatedAt }) => id === last.id && updatedAt === last.updatedAt
  )
  if (joint < 0) return page
  const newest = new Set(page.items.map(({ id }) => id))
  const below = known.items.slice(joint + 1).filter(({ id }) => !newest.has(id))
  return { items: [...page.items, ...below], nextCursor: known.nextCursor }
}

/** Older conversations were read. One that moved to the top meanwhile keeps its place there. */
export function withOlderPage(known: ConversationPage, page: ConversationPage): ConversationPage {
  const ids = new Set(known.items.map(({ id }) => id))
  return {
    items: [...known.items, ...page.items.filter(({ id }) => !ids.has(id))],
    nextCursor: page.nextCursor
  }
}

export type Period = 'today' | 'yesterday' | 'week' | 'older'

/** The start of the day `days` before the one of `now`, on this computer's clock. */
function dayStart(now: number, days: number): number {
  const date = new Date(now)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - days).getTime()
}

function periodOf(iso: string, now: number): Period {
  const at = Date.parse(iso)
  if (at >= dayStart(now, 0)) return 'today'
  if (at >= dayStart(now, 1)) return 'yesterday'
  return at >= dayStart(now, 7) ? 'week' : 'older'
}

/** The conversations in the order given, under the period in which each was last used. */
export function byPeriod(
  items: readonly ConversationSummary[],
  now: number
): { period: Period; items: ConversationSummary[] }[] {
  const groups: { period: Period; items: ConversationSummary[] }[] = []
  for (const item of items) {
    const period = periodOf(item.updatedAt, now)
    const group = groups.find((other) => other.period === period)
    if (group) group.items.push(item)
    else groups.push({ period, items: [item] })
  }
  return groups
}

const when = (iso: string, style: Intl.DateTimeFormatOptions): string => {
  const date = new Date(iso)
  return isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(text().locale, style).format(date)
}

/** "16/12/2026", on this computer's clock; '' when the time cannot be read. */
export const dateOf = (iso: string): string =>
  when(iso, { day: '2-digit', month: '2-digit', year: 'numeric' })

/** The same with the time of day: "14:21 16/12/2026". */
export const dateTimeOf = (iso: string): string =>
  when(iso, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  })
