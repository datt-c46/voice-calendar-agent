import type {
  CalendarEventDTO,
  EventDateTime,
  RepeatRule,
  SeriesScope,
  UpdateEventInput
} from '../../../shared/backend'
import {
  eventEnd,
  eventStart,
  isOccurrence,
  isSameEvent,
  isSeries,
  knownSince,
  seriesId
} from './agenda'
import {
  addDays,
  addMonths,
  daysBetween,
  eventTimes,
  monthsBetween,
  zonedIso,
  zonedTimes,
  type EventSpan
} from './eventTimes'
import { withGuests, withoutGuests } from './guests'
import { dateInMonth, ruleOf } from './repeatRules'

/** A change that the calendar has saved. */
export interface EventSave {
  /** The event as it was when the form was opened. */
  before: CalendarEventDTO
  patch: UpdateEventInput
  /** The same event now. It can have another id: an occurrence changed alone may leave its series. */
  after: CalendarEventDTO
}

/** The details that a change names as they are to be. */
const DETAILS = [
  'summary',
  'description',
  'location',
  'reminders',
  'emailReminders',
  'color',
  'showAs',
  'visibility'
] as const

const movesEvent = ({ start, end, allDay }: UpdateEventInput): boolean =>
  start !== undefined || end !== undefined || allDay !== undefined

/** The occurrence at hand is no longer one of the series it was in. */
const hasLeft = ({ before, after }: EventSave): boolean => seriesId(after) !== seriesId(before)

/**
 * The occurrences that were changed have other ids now: Google Calendar names each after its time, the app's own
 * calendar counts them. (Another repetition changes more than that: some of them are gone.)
 */
const isRenumbered = (save: EventSave): boolean =>
  hasLeft(save) || (save.before.provider === 'google' && save.patch.start !== undefined)

/** When an event is once a change has moved it. */
function movedSpan(event: CalendarEventDTO, patch: UpdateEventInput): EventSpan {
  const { allDay = event.allDay } = patch
  const { timeZone } = event.start
  const at = (value: string | undefined, now: EventDateTime): EventDateTime => {
    if (value === undefined) return now
    if (!allDay) return { dateTime: value, timeZone }
    return { dateTime: zonedIso({ date: value, time: '00:00' }, timeZone), date: value, timeZone }
  }
  return { allDay, start: at(patch.start, event.start), end: at(patch.end, event.end) }
}

/**
 * A change, from what the calendar answered. For an occurrence that Google Calendar could not read back, that is the
 * repeating event itself: the occurrence is where the change has put it, or the first one of a series of its own. An id
 * that cannot be told is '' until the calendar is read again.
 */
export function eventSave(
  before: CalendarEventDTO,
  patch: UpdateEventInput,
  answer: CalendarEventDTO
): EventSave {
  const save = { before, patch, after: answer }
  if (!isOccurrence(before) || !isSeries(answer)) return save
  const span = hasLeft(save) ? {} : movedSpan(before, patch)
  const id = isRenumbered(save) ? '' : before.id
  return { ...save, after: { ...answer, ...span, id, seriesId: answer.id } }
}

/** Which occurrences a change was for. Another repetition is never one for a single occurrence. */
function scopeOf({ before, patch }: EventSave): SeriesScope {
  if (!isOccurrence(before)) return 'series'
  return patch.scope ?? (patch.repeat === undefined ? 'occurrence' : 'series')
}

/** Whether `shown`, another occurrence or the repeating event itself, was changed too. */
function isMeantToo(shown: CalendarEventDTO, save: EventSave): boolean {
  if (seriesId(shown) !== seriesId(save.before)) return false
  const scope = scopeOf(save)
  const isLater = eventStart(shown) >= eventStart(save.before)
  return scope === 'series' || (scope === 'following' && isLater)
}

/**
 * `shown` with the new details. They are taken from the change, not from the answer: the occurrence at hand may have
 * kept own details in Google Calendar.
 */
function withDetails(shown: CalendarEventDTO, { patch, after }: EventSave): CalendarEventDTO {
  const named = DETAILS.filter((detail) => detail in patch)
  const next: CalendarEventDTO = {
    ...shown,
    ...Object.fromEntries(named.map((detail) => [detail, patch[detail] ?? undefined]))
  }
  // The calendar's default is one for the e-mails too.
  if (patch.reminders === null) next.emailReminders = undefined
  if (patch.meet !== undefined) next.meetUrl = patch.meet ? after.meetUrl : undefined
  if (patch.response) next.myResponse = patch.response
  const { addGuests = [], removeGuests = [] } = patch
  if (addGuests.length || removeGuests.length) {
    const left = withoutGuests(shown.guests ?? [], removeGuests)
    next.guests = withGuests(left, addGuests, after.guests)
  }
  return next
}

/** The day another occurrence comes to be on when one goes `from` a day `to` another. `rule`: the one it then has. */
function movedDay(day: string, from: string, to: string, rule: RepeatRule | null): string {
  const days = daysBetween(from, to)
  if (days === 0 || !rule || rule.every === 'daily' || rule.every === 'weekly')
    return addDays(day, days)
  // The same date of its own month, or the same one of its weekdays.
  const date = addMonths(to, monthsBetween(from, day))
  const [weekday] = rule.days ?? []
  return rule.week === undefined || !weekday
    ? date
    : dateInMonth(date, { day: weekday, week: rule.week })
}

/** When `shown` is after it went along with the occurrence at hand: as far from it as before, at the same new hours. */
function movedAlong(shown: CalendarEventDTO, { before, patch, after }: EventSave): EventSpan {
  const { allDay, start, end } = shown
  if (!movesEvent(patch)) return { allDay, start, end }
  const [own, from, to] = [shown, before, after].map(eventTimes)
  const rule = patch.repeat === undefined ? ruleOf(after) : null
  const startDate = movedDay(
    own.startDate,
    from.startDate,
    to.startDate,
    rule === 'custom' ? null : rule
  )
  const endDate = addDays(startDate, daysBetween(to.startDate, to.endDate))
  return zonedTimes({ ...to, startDate, endDate }, start.timeZone)
}

/** What `shown` has become by a change that was meant for it too. */
function changedAlong(shown: CalendarEventDTO, save: EventSave): CalendarEventDTO {
  const { patch, after } = save
  const next = withDetails(shown, save)
  if (!movesEvent(patch) && !hasLeft(save)) return next
  const { repeat = shown.repeat, repeatRule } = after
  const ids = isOccurrence(shown)
    ? { id: isRenumbered(save) ? '' : shown.id, seriesId: seriesId(after) }
    : {}
  return { ...next, ...movedAlong(shown, save), repeat, repeatRule, ...ids }
}

/**
 * What takes the place of `shown` as soon as a change is saved: the saved event its own, and the other occurrences get
 * the new details and times when they were meant too, without an id while the new one is not known. null: an occurrence
 * that may be gone, for its event repeats in another way now.
 */
export function afterSave(shown: CalendarEventDTO, save: EventSave): CalendarEventDTO | null {
  if (isSameEvent(shown, save.before)) return save.after
  // One without an id was not in the calendar any more: it stays as it was.
  if (!shown.id || !isMeantToo(shown, save)) return shown
  if (save.patch.repeat === undefined) return changedAlong(shown, save)
  // The event itself: the occurrence at hand stands for it now.
  return isOccurrence(shown) ? null : save.after
}

/**
 * What takes the place of `shown` once the calendar was read again after a change, at `now` (null: that failed): the
 * event as it is now. An occurrence that its event has no more loses its id, for nothing is left to change.
 */
export function afterReading(
  shown: CalendarEventDTO,
  save: EventSave,
  events: readonly CalendarEventDTO[] | null,
  now: number
): CalendarEventDTO {
  const { before, patch, after } = save
  const series = seriesId(shown)
  if (series !== seriesId(before) && series !== seriesId(after)) return shown
  /** By its id; where that has changed, by its time. */
  const found = (event: CalendarEventDTO): CalendarEventDTO | undefined => {
    const same = events?.filter((other) => isSameEvent(other, event))
    return same?.find((other) => other.id === event.id) ?? same?.[0]
  }
  if (!isSeries(shown)) {
    const isSaved = shown.id === after.id && isSameEvent(shown, after)
    if (patch.repeat === undefined || isSaved || !isMeantToo(shown, save))
      return found(shown) ?? shown
    // It is still there when the new repetition has one at its time.
    const place = { ...changedAlong(shown, save), id: '', seriesId: seriesId(after) }
    return found(place) ?? { ...shown, id: '' }
  }
  // The event itself is shown at its first occurrence. When that one has left it, the next one stands for the rest.
  if (!events || eventEnd(shown) <= knownSince(now)) return shown
  const [first] = events
    .filter((event) => seriesId(event) === series && eventStart(event) >= eventStart(shown))
    .sort((a, b) => eventStart(a) - eventStart(b))
  if (!first) return shown
  if (eventStart(first) > eventStart(shown)) return first
  // The later ones may have been cut off: it ends before them then.
  const { repeat, repeatRule } = first
  return repeatRule ? { ...shown, repeat, repeatRule } : shown
}
