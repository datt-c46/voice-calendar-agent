import {
  MAX_REMINDER_MINUTES,
  WEEKDAYS,
  type CalendarEventDTO,
  type Weekday
} from '../../../shared/backend'
import { text } from '../../../shared/i18n'
import type { EventQuery } from '../../../shared/ipc'
import { addDays, addMonths, weekdayOf } from './eventTimes'

/** How much of the calendar a short list shows. */
export const UPCOMING_SHOWN = 5
export const RECENT_SHOWN = 3
export const RECENT_DAYS = 7
const DAY_MS = 86_400_000
/** The most events in one answer. A daily event alone takes one for every day, and one row of the panel. */
const MOST_ASKED = 250
/** Notifications come up to 4 weeks before an event: what starts until then, and a day more, has to be known. */
const KNOWN_AHEAD_MS = MAX_REMINDER_MINUTES * 60_000 + DAY_MS

export interface Agenda {
  /** Not over yet, the next one first. */
  upcoming: CalendarEventDTO[]
  /** Over within the last days, the latest one first. */
  recent: CalendarEventDTO[]
}

export const EMPTY_AGENDA: Agenda = { upcoming: [], recent: [] }

/** When an event that has not ended starts: in this week, later this month, or after that. */
export type AgendaGroupId = 'thisWeek' | 'thisMonth' | 'later'
export const AGENDA_GROUPS: readonly AgendaGroupId[] = ['thisWeek', 'thisMonth', 'later']
/** How many rows each group of the calendar column shows. */
export const GROUP_SHOWN: Readonly<Record<AgendaGroupId, number>> = {
  thisWeek: 30,
  thisMonth: 20,
  later: 10
}

export interface AgendaGroup {
  id: AgendaGroupId
  /** The next one first. */
  events: CalendarEventDTO[]
}

/** What the calendar column shows: the groups that have events, in their order, and what has just ended. */
export interface AgendaView {
  groups: AgendaGroup[]
  /** Over within the last days, the latest one first. */
  recent: CalendarEventDTO[]
}

export const EMPTY_VIEW: AgendaView = { groups: [], recent: [] }

const instant = (value: string | undefined): number => (value ? Date.parse(value) : NaN)
export const eventStart = (event: CalendarEventDTO): number => instant(event.start?.dateTime)
export const eventEnd = (event: CalendarEventDTO): number => instant(event.end?.dateTime)

/** The event has ended. One whose end cannot be read is never taken as over. */
export const isOver = (event: CalendarEventDTO, now: number): boolean => eventEnd(event) <= now

/** A timed event that has started and not ended (an all-day event is "today", not "now"). */
export const isHappening = (event: CalendarEventDTO, now: number): boolean =>
  !event.allDay && eventStart(event) <= now && now < eventEnd(event)

type EventRef = Pick<CalendarEventDTO, 'id' | 'repeat' | 'seriesId'>

/**
 * The id that stands for all occurrences of a repeating event; an event that happens once has only its own. Replies
 * stored before the server named it have it in the id of the occurrence: `<series>_3` in the app's own calendar,
 * `<series>_20261216T030000Z` in Google Calendar.
 */
export const seriesId = (event: EventRef): string =>
  event.seriesId ?? (event.repeat ? event.id.replace(/(?<=.)_\d+(?:T\d{6}Z)?$/, '') : event.id)

/** One occurrence of a repeating event. */
export const isOccurrence = (event: EventRef): boolean => seriesId(event) !== event.id

/** A repeating event itself, which stands for all of its occurrences. */
export const isSeries = (event: EventRef): boolean => !!event.repeat && !isOccurrence(event)

/** On which days an event repeats, however long: while that stays, the id of an occurrence stands for the same one. */
function patternOf({ repeat, repeatRule }: CalendarEventDTO): string | undefined {
  if (repeat !== 'custom' || !repeatRule) return repeat
  const { every, interval, days, week } = repeatRule
  return [every, interval, days, week].join(' ')
}

/**
 * Whether two copies are of the same event. Occurrences are told by their time: when their event comes to repeat in
 * another way, or not at all, they get other ids, and in the app's own calendar an id can stand for another one then.
 * One that has lost its id is told by its time alone.
 */
export function isSameEvent(a: CalendarEventDTO, b: CalendarEventDTO): boolean {
  const sameTime = eventStart(a) === eventStart(b)
  if (a.id && a.id === b.id) return !isOccurrence(a) || sameTime || patternOf(a) === patternOf(b)
  return sameTime && seriesId(a) === seriesId(b) && !isSeries(a) && !isSeries(b)
}

/** The first event of each series, in the order given. */
function oncePerSeries(events: readonly CalendarEventDTO[]): CalendarEventDTO[] {
  const seen = new Set<string>()
  return events.filter((event) => {
    const id = seriesId(event)
    return !seen.has(id) && seen.add(id)
  })
}

/** Events that ended before this time are not asked for. */
export const knownSince = (now: number): number => now - RECENT_DAYS * DAY_MS

/** What to ask the calendar for: what is still ahead, and what the last days held. */
export function agendaQueries(now: Date): { upcoming: EventQuery; recent: EventQuery } {
  const at = now.toISOString()
  return {
    upcoming: { timeMin: at, maxResults: MOST_ASKED },
    recent: {
      timeMin: new Date(knownSince(now.getTime())).toISOString(),
      timeMax: at,
      maxResults: MOST_ASKED
    }
  }
}

/**
 * What else to ask after an `answer` about what is ahead, from its last event on; null once enough is known. Only a
 * calendar with many events on every day needs it: one answer holds 250.
 */
export function queryAfter(
  query: EventQuery,
  answer: readonly CalendarEventDTO[],
  now: Date
): EventQuery | null {
  const last = answer.length < MOST_ASKED ? NaN : eventStart(answer[answer.length - 1])
  const until = now.getTime() + KNOWN_AHEAD_MS
  if (!(last > instant(query.timeMin) && last < until)) return null
  return {
    timeMin: new Date(last).toISOString(),
    timeMax: new Date(until).toISOString(),
    maxResults: MOST_ASKED
  }
}

/**
 * Splits what the calendar answered (both lists together, in any order) at `now`: all events that have not ended, the
 * next one first, and the latest ones that ended within the last days. A repeating event has one row in each: its next
 * and its latest occurrence, so a daily one does not push everything else out.
 */
function split(events: readonly CalendarEventDTO[], now: number): Agenda {
  const known = new Map<string, CalendarEventDTO>()
  for (const event of events) {
    if (event.status === 'cancelled' || Number.isNaN(eventStart(event))) continue
    if (Number.isNaN(eventEnd(event))) continue
    known.set(event.id, event)
  }
  const all = [...known.values()]
  const byTitle = (a: CalendarEventDTO, b: CalendarEventDTO): number =>
    a.summary.localeCompare(b.summary)
  const upcoming = all
    .filter((event) => !isOver(event, now))
    .sort((a, b) => eventStart(a) - eventStart(b) || eventEnd(a) - eventEnd(b) || byTitle(a, b))
  const recent = all
    .filter((event) => isOver(event, now) && eventEnd(event) > knownSince(now))
    .sort((a, b) => eventEnd(b) - eventEnd(a) || eventStart(b) - eventStart(a) || byTitle(a, b))
  return { upcoming: oncePerSeries(upcoming), recent: oncePerSeries(recent).slice(0, RECENT_SHOWN) }
}

/** The next five events that have not ended, and the latest three that ended within the last days (see `split`). */
export function agendaOf(events: readonly CalendarEventDTO[], now: number): Agenda {
  const { upcoming, recent } = split(events, now)
  return { upcoming: upcoming.slice(0, UPCOMING_SHOWN), recent }
}

/**
 * The group of an event that has not ended, by the days of its own time zone, as `dayLabel` counts them: one that
 * began before this week and still goes on is in this week. Its start has to be readable.
 */
export function agendaGroupOf(
  event: CalendarEventDTO,
  now: number,
  weekStart: Weekday = 'mon'
): AgendaGroupId {
  const timeZone = zoneOf(event.start?.timeZone)
  const today = dateIn(now, timeZone)
  const intoWeek = (WEEKDAYS.indexOf(weekdayOf(today)) - WEEKDAYS.indexOf(weekStart) + 7) % 7
  const nextWeek = addDays(today, 7 - intoWeek)
  const nextMonth = addMonths(`${today.slice(0, 7)}-01`, 1)
  const first =
    event.allDay && event.start.date ? event.start.date : dateIn(eventStart(event), timeZone)
  if (first < nextWeek) return 'thisWeek'
  if (first < nextMonth) return 'thisMonth'
  return 'later'
}

/**
 * What the calendar column shows (see `split`): the events that have not ended in their groups, each up to its
 * `GROUP_SHOWN`, groups without events left out; and the latest ones that have ended. The week begins on Monday,
 * as in Vietnam, Britain and China.
 */
export function agendaView(
  events: readonly CalendarEventDTO[],
  now: number,
  weekStart: Weekday = 'mon'
): AgendaView {
  const { upcoming, recent } = split(events, now)
  const rows: Record<AgendaGroupId, CalendarEventDTO[]> = { thisWeek: [], thisMonth: [], later: [] }
  for (const event of upcoming) {
    const id = agendaGroupOf(event, now, weekStart)
    if (rows[id].length < GROUP_SHOWN[id]) rows[id].push(event)
  }
  return {
    groups: AGENDA_GROUPS.filter((id) => rows[id].length > 0).map((id) => ({
      id,
      events: rows[id]
    })),
    recent
  }
}

const DAY_PARTS: Intl.DateTimeFormatOptions = { year: 'numeric', month: '2-digit', day: '2-digit' }
/** One formatter of days for each time zone: the calendar column reads hundreds of events every half minute. */
const dayFormats = new Map<string, Intl.DateTimeFormat>()

/** Writes `2026-12-16` in a time zone; undefined when it is none. */
function daysIn(timeZone: string): Intl.DateTimeFormat | undefined {
  let format = dayFormats.get(timeZone)
  if (!format) {
    try {
      format = new Intl.DateTimeFormat('en-CA', { ...DAY_PARTS, timeZone })
    } catch {
      return undefined
    }
    dayFormats.set(timeZone, format)
  }
  return format
}

function zoneOf(timeZone: string | undefined): string | undefined {
  return timeZone && daysIn(timeZone) ? timeZone : undefined
}

/**
 * `2026-12-16` of an instant in a time zone. Without one it is the day of this machine, whose time zone is looked up
 * each time: it can change while the app is open.
 */
function dateIn(at: number, timeZone: string | undefined): string {
  const format = (timeZone && daysIn(timeZone)) || new Intl.DateTimeFormat('en-CA', DAY_PARTS)
  const parts = format.formatToParts(new Date(at))
  const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

const dayNumber = (date: string): number => Date.parse(`${date}T00:00:00Z`) / DAY_MS

/**
 * The day an event starts on, as people say it: "Hôm nay", "Ngày mai", "Hôm qua", otherwise the weekday and the date
 * ("Th 4, 16/12"; with the year when it is not this year). Days are those of the event's own time zone.
 */
export function dayLabel(event: CalendarEventDTO, now: number): string {
  const { agenda, locale } = text()
  const timeZone = zoneOf(event.start?.timeZone)
  const today = dateIn(now, timeZone)
  const day =
    event.allDay && event.start.date ? event.start.date : dateIn(eventStart(event), timeZone)
  const ahead = dayNumber(day) - dayNumber(today)
  if (ahead === 0) return agenda.today
  if (ahead === 1) return agenda.tomorrow
  if (ahead === -1) return agenda.yesterday
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' })
  }).format(new Date(`${day}T12:00:00Z`))
}

/** `09:00` of an instant in a time zone. */
export function clockTime(iso: string | undefined, timeZone?: string): string {
  const at = instant(iso)
  if (Number.isNaN(at)) return ''
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zoneOf(timeZone),
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(new Date(at))
  const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? '00'
  return `${get('hour') === '24' ? '00' : get('hour')}:${get('minute')}`
}

/** "09:00 – 10:00", "Cả ngày": the hours of an event without its day. */
export function agendaHours(event: CalendarEventDTO): string {
  if (event.allDay) return text().event.allDay
  const start = clockTime(event.start.dateTime, event.start.timeZone)
  const end = clockTime(event.end.dateTime, event.end.timeZone)
  return `${start} – ${end}`
}

/** "Hôm nay · 09:00 – 10:00", "Ngày mai · Cả ngày": when an event of the side panel is. */
export const agendaWhen = (event: CalendarEventDTO, now: number): string =>
  `${dayLabel(event, now)} · ${agendaHours(event)}`
