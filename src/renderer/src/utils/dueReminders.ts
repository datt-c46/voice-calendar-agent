import type { CalendarEventDTO } from '../../../shared/backend'
import { text } from '../../../shared/i18n'
import { eventStart, seriesId } from './agenda'
import { eventStartText } from './eventFormat'
import { cleanReminders, splitReminder } from './reminders'

const MINUTE_MS = 60_000
/** A notification that the app could not show in time (it was closed, the computer slept) is dropped after this. */
const LATE_MS = 2 * MINUTE_MS
/** So is every notification of an event that began longer ago than this. */
const BEGUN_MS = MINUTE_MS

export interface DueReminder {
  /** The event, its start and the minutes before it: what makes a notification the same one when read again. */
  key: string
  event: CalendarEventDTO
  minutes: number
}

/** The start that notifications are counted from; an all-day event starts at midnight on this computer. */
const countedFrom = (event: CalendarEventDTO): number =>
  event.allDay && event.start?.date
    ? new Date(`${event.start.date}T00:00:00`).getTime()
    : eventStart(event)

/**
 * The notifications that were shown for events that are gone, by start and minutes. An occurrence changed alone gets
 * another id in the app's own calendar: it is one of these under its new name.
 */
function shownForGone(
  events: readonly CalendarEventDTO[],
  raised: ReadonlySet<string>
): ReadonlySet<string> {
  const known = new Set(events.map((event) => `${seriesId(event)} ${countedFrom(event)}`))
  const keys = [...raised].map((key) => key.split(' '))
  return new Set(
    keys
      .filter(([series, start]) => !known.has(`${series} ${start}`))
      .map(([, start, minutes]) => `${start} ${minutes}`)
  )
}

/**
 * The notifications to show at `now`, without those that `raised` has the key of. Only the ones an event has itself:
 * one that follows the default of its calendar does not say here what that is.
 */
export function dueReminders(
  events: readonly CalendarEventDTO[],
  now: number,
  raised: ReadonlySet<string>
): DueReminder[] {
  const due = new Map<string, DueReminder>()
  const gone = shownForGone(events, raised)
  for (const event of events) {
    const start = countedFrom(event)
    if (event.status === 'cancelled' || now > start + BEGUN_MS) continue
    for (const minutes of cleanReminders(event.reminders ?? [])) {
      const late = now - (start - minutes * MINUTE_MS)
      // An event that starts or stops repeating changes its id, not its series.
      const key = `${seriesId(event)} ${start} ${minutes}`
      const shown = raised.has(key) || gone.has(`${start} ${minutes}`)
      if (late >= 0 && late <= LATE_MS && !shown) due.set(key, { key, event, minutes })
    }
  }
  return [...due.values()]
}

/** The notification in words: "Họp nhóm", "Bắt đầu sau 30 phút · 15:00, Thứ Năm 17/12 · Phòng 402". */
export function reminderNotice(
  event: CalendarEventDTO,
  minutes: number
): { title: string; body: string } {
  const { event: t } = text()
  const { amount, unit } = splitReminder(minutes)
  const place = event.location?.trim().replace(/\s+/g, ' ')
  return {
    title: event.summary || t.untitled,
    body: [amount > 0 ? t.startsIn(amount, unit) : t.startsNow, eventStartText(event), place]
      .filter(Boolean)
      .join(' · ')
  }
}
