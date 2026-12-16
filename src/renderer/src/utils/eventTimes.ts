import {
  WEEKDAYS,
  type CalendarEventDTO,
  type EventDateTime,
  type Weekday
} from '../../../shared/backend'

const MINUTE_MS = 60_000
const DAY_MINUTES = 1440
/** The hours of an event that had none. */
const FIRST_HOURS = { startTime: '09:00', endTime: '10:00' }
const FIRST_LENGTH = 60

/** A day (`2026-12-16`) and a clock time (`10:00`), as a calendar in some time zone shows them. */
export interface WallTime {
  date: string
  time: string
}

/** The time zone when it is one; undefined stands for the one of this machine. */
export function validTimeZone(timeZone: string | undefined): string | undefined {
  if (!timeZone) return undefined
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone })
    return timeZone
  } catch {
    return undefined
  }
}

function wallTimeAt(at: number, timeZone: string | undefined): WallTime {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).formatToParts(at)
  const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? ''
  const date = `${get('year').padStart(4, '0')}-${get('month')}-${get('day')}`
  return { date, time: `${get('hour')}:${get('minute')}` }
}

/** What the calendar and the clock show at an instant in a time zone; null when the instant cannot be read. */
export function wallTime(iso: string | undefined, timeZone?: string): WallTime | null {
  const at = iso ? Date.parse(iso) : NaN
  return Number.isNaN(at) ? null : wallTimeAt(at, validTimeZone(timeZone))
}

// Days and clock times as minutes, without any time zone: what is written on the calendar can be counted with them.
const minutesOf = ({ date, time }: WallTime): number =>
  Date.parse(`${date}T${time}:00Z`) / MINUTE_MS
function fromMinutes(minutes: number): WallTime {
  const iso = new Date(minutes * MINUTE_MS).toISOString()
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) }
}
const dayMinutes = (date: string): number => minutesOf({ date, time: '00:00' })

/** A day of these centuries. While its year is typed ("0202-12-16") a date is none yet. */
export const isDate = (date: string): boolean => /^(?:19|2\d)\d{2}-\d{2}-\d{2}$/.test(date)

export const addDays = (date: string, days: number): string =>
  fromMinutes(dayMinutes(date) + days * DAY_MINUTES).date

export const daysBetween = (from: string, to: string): number =>
  (dayMinutes(to) - dayMinutes(from)) / DAY_MINUTES

export const daysInMonth = (date: string): number =>
  new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate()

/** The same day so many months on; a day that month does not have is its last one. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number)
  const first = new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10)
  return addDays(first, Math.min(day, daysInMonth(first)) - 1)
}

/** How many months the month of one day is after that of another. */
export function monthsBetween(from: string, to: string): number {
  const [[fromYear, fromMonth], [year, month]] = [from, to].map((date) =>
    date.split('-').map(Number)
  )
  return (year - fromYear) * 12 + month - fromMonth
}

export const weekdayOf = (date: string): Weekday =>
  WEEKDAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]

/** How far the clocks of a time zone are ahead of UTC at an instant, in minutes. */
const offsetAt = (at: number, timeZone: string | undefined): number =>
  Math.round(minutesOf(wallTimeAt(at, timeZone)) - at / MINUTE_MS)

/**
 * `2026-12-16T10:00:00+07:00`: the instant at which the calendar and the clock of a time zone show this. Where the
 * clocks are set forward over it, it is as much later; where they are set back and show it twice, it is the first one.
 */
export function zonedIso(wall: WallTime, zone: string | undefined): string {
  const timeZone = validTimeZone(zone)
  const minutes = minutesOf(wall)
  // The clocks are not set twice within two days.
  const [before, after] = [-DAY_MINUTES, DAY_MINUTES].map((shift) =>
    offsetAt((minutes + shift) * MINUTE_MS, timeZone)
  )
  const holds = (offset: number): boolean =>
    offsetAt((minutes - offset) * MINUTE_MS, timeZone) === offset
  const offset = holds(before) ? before : after
  const { date, time } = fromMinutes(minutes + (holds(offset) ? 0 : after - before))
  const ahead = fromMinutes(Math.abs(offset)).time
  return `${date}T${time}:00${offset < 0 ? '-' : '+'}${ahead}`
}

/** When an event is, as the form shows it. The end date of an all-day event is its last day. */
export interface EventTimes {
  allDay: boolean
  startDate: string
  startTime: string
  endDate: string
  endTime: string
}

/** The part of an event that says when it is. */
export type EventSpan = Pick<CalendarEventDTO, 'allDay' | 'start' | 'end'>

/** The times of an event in its own time zone; what cannot be read is ''. */
export function eventTimes({ allDay, start, end }: EventSpan): EventTimes {
  const from = wallTime(start?.dateTime, start?.timeZone)
  const to = wallTime(end?.dateTime, start?.timeZone)
  if (!allDay) {
    return {
      allDay,
      startDate: from?.date ?? '',
      startTime: from?.time ?? '',
      endDate: to?.date ?? '',
      endTime: to?.time ?? ''
    }
  }
  const startDate = start?.date ?? from?.date ?? ''
  const after = end?.date ?? to?.date ?? ''
  const last = isDate(after) ? addDays(after, -1) : startDate
  return { allDay, startDate, endDate: last > startDate ? last : startDate, ...FIRST_HOURS }
}

/** Complete times as the calendar writes them: instants in a time zone, and for whole days the dates too. */
export function zonedTimes(times: EventTimes, timeZone: string): EventSpan {
  const { allDay, startDate, startTime, endDate, endTime } = times
  const at = (date: string, time: string): EventDateTime => ({
    dateTime: zonedIso({ date, time }, timeZone),
    ...(allDay ? { date } : {}),
    timeZone
  })
  return allDay
    ? { allDay, start: at(startDate, '00:00'), end: at(addDays(endDate, 1), '00:00') }
    : { allDay, start: at(startDate, startTime), end: at(endDate, endTime) }
}

// NaN while something is missing.
const startOf = ({ allDay, startDate, startTime }: EventTimes): number =>
  isDate(startDate) ? minutesOf({ date: startDate, time: allDay ? '00:00' : startTime }) : NaN
const endOf = ({ allDay, endDate, endTime }: EventTimes): number =>
  isDate(endDate) ? minutesOf({ date: endDate, time: allDay ? '00:00' : endTime }) : NaN
const lengthOf = (times: EventTimes): number => endOf(times) - startOf(times)
const isInOrder = (times: EventTimes): boolean =>
  times.allDay ? lengthOf(times) >= 0 : lengthOf(times) > 0

/**
 * The times when the event starts at another one: the end comes along, so it lasts as long as before. `before`: as they
 * were when the start came to be edited, for the steps in between ("0", "08") are no times anybody meant.
 */
export function startingAt(
  before: EventTimes,
  { date: startDate, time: startTime }: WallTime
): EventTimes {
  const next = { ...before, startDate, startTime }
  const start = startOf(next)
  // Not complete yet; or the end was set first, ahead of the start, and this is the start that belongs to it.
  if (Number.isNaN(start) || (!isInOrder(before) && isInOrder(next))) return next
  const length = isInOrder(before) ? lengthOf(before) : before.allDay ? 0 : FIRST_LENGTH
  const end = fromMinutes(start + length)
  return { ...next, endDate: end.date, ...(before.allDay ? {} : { endTime: end.time }) }
}

/** Whole days instead of hours, or the other way round, over the same days. */
export function withAllDay(times: EventTimes, allDay: boolean): EventTimes {
  const { startDate, startTime, endDate, endTime } = times
  if (!isDate(endDate)) return { ...times, allDay }
  // Midnight belongs to the day before: an evening until 00:00 is on one day, and needs the next one back.
  const untilMidnight = allDay && endTime === '00:00' && endDate > startDate
  const overMidnight = !allDay && endDate === startDate && endTime <= startTime
  const days = untilMidnight ? -1 : overMidnight ? 1 : 0
  return { ...times, allDay, endDate: addDays(endDate, days) }
}

export const sameStart = (a: EventTimes, b: EventTimes): boolean =>
  a.allDay === b.allDay && a.startDate === b.startDate && (a.allDay || a.startTime === b.startTime)

export const sameTimes = (a: EventTimes, b: EventTimes): boolean =>
  sameStart(a, b) && a.endDate === b.endDate && (a.allDay || a.endTime === b.endTime)

/** What is wrong with typed times: one is missing, or the event does not end after it starts. */
export function timesProblem(times: EventTimes, timeZone: string): 'time' | 'order' | null {
  if (Number.isNaN(lengthOf(times))) return 'time'
  const { start, end } = zonedTimes(times, timeZone)
  return Date.parse(end.dateTime) > Date.parse(start.dateTime) ? null : 'order'
}
