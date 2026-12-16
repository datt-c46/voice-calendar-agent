import type { CalendarEventDTO } from '../../../shared/backend'
import { text } from '../../../shared/i18n'
import { validTimeZone, wallTime, type EventSpan } from './eventTimes'

/** `15:00 • 06/11/2026` (the date as the chosen language writes it), in the event's time zone (the server expresses times in the user's zone). */
export function formatEventTime(isoString: string | undefined, timeZone?: string): string {
  if (!isoString) return ''
  const d = new Date(isoString)
  if (isNaN(d.getTime())) return isoString
  const parts = new Intl.DateTimeFormat('vi-VN', {
    timeZone: validTimeZone(timeZone),
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour12: false
  }).formatToParts(d)
  const get = (type: string): string => parts.find((p) => p.type === type)?.value || '00'
  return `${get('hour')}:${get('minute')} • ${text().date(get('year'), get('month'), get('day'))}`
}

/**
 * End of a timed event: just `10:00` when it ends on the day it starts (in the zones it is shown in), otherwise the
 * full `10:00 • 07/11/2026`.
 */
export function formatEventEnd(
  endIso: string | undefined,
  endTimeZone?: string,
  startIso?: string,
  startTimeZone?: string
): string {
  const end = formatEventTime(endIso, endTimeZone)
  const [endTime, endDate] = end.split(' • ')
  const startDate = formatEventTime(startIso, startTimeZone).split(' • ')[1]
  return endDate && endDate === startDate ? endTime : end
}

/** All-day `YYYY-MM-DD` → `06/11/2026`. */
export function formatEventDate(date: string): string {
  const [y, m, d] = date.split('-')
  return y && m && d ? text().date(y, m, d) : date
}

/** The all-day end date is exclusive: a one-day event on 06/11 ends on 07/11. */
export function lastAllDayDate(start: string, endExclusive: string | undefined): string | null {
  if (!endExclusive) return null
  const end = new Date(`${endExclusive}T00:00:00Z`)
  if (isNaN(end.getTime())) return null
  end.setUTCDate(end.getUTCDate() - 1)
  const last = end.toISOString().slice(0, 10)
  return last > start ? last : null
}

/** `Th 4, 16/12/2026` of a `YYYY-MM-DD` date: the weekday as the chosen language shortens it, then the date. */
export function formatEventDay(date: string): string {
  const at = new Date(`${date}T12:00:00Z`)
  if (isNaN(at.getTime())) return date
  const weekday = new Intl.DateTimeFormat(text().locale, {
    timeZone: 'UTC',
    weekday: 'short'
  }).format(at)
  return `${weekday}, ${formatEventDate(date)}`
}

/** "15:00, Thứ Năm 17/12", "Cả ngày, Thứ Năm 17/12": when an event starts. '' when its time cannot be read. */
export function eventStartText(event: CalendarEventDTO): string {
  const { event: t, locale } = text()
  const start =
    event.allDay && event.start?.date
      ? { time: t.allDay, date: event.start.date }
      : wallTime(event.start?.dateTime, event.start?.timeZone)
  if (!start) return ''
  const { time, date } = start
  const [, month, day] = date.split('-')
  const weekday = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'long' }).format(
    new Date(`${date}T12:00:00Z`)
  )
  return t.startsAt(time, weekday, day, month)
}

/**
 * When an event is, in two parts of different weight: the hours ("10:00 – 11:00", "Cả ngày") and the day
 * ("Th 4, 16/12/2026"; from one day to another when it spans several).
 */
export function eventWhen(event: EventSpan): { time: string; day: string } {
  const startDate = event.allDay ? event.start?.date : undefined
  if (startDate) {
    const last = lastAllDayDate(startDate, event.end?.date)
    return {
      time: text().event.allDay,
      day: formatEventDay(startDate) + (last ? ` → ${formatEventDay(last)}` : '')
    }
  }
  const start = wallTime(event.start?.dateTime, event.start?.timeZone)
  const end = wallTime(event.end?.dateTime, event.end?.timeZone)
  if (!start) return { time: '', day: '' }
  if (!end) return { time: start.time, day: formatEventDay(start.date) }
  return {
    time: `${start.time} – ${end.time}`,
    day:
      formatEventDay(start.date) + (end.date === start.date ? '' : ` → ${formatEventDay(end.date)}`)
  }
}
