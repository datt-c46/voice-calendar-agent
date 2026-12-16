import {
  INVITATION_ANSWERS,
  MAX_GUESTS_AT_ONCE,
  MAX_REMINDERS,
  SERIES_SCOPES,
  type CalendarEventDTO,
  type EventColor,
  type EventGuest,
  type EventShowAs,
  type EventVisibility,
  type InvitationAnswer,
  type ReminderUnit,
  type SeriesScope,
  type UpdateEventInput
} from '../../../shared/backend'
import { isOccurrence } from './agenda'
import { isEventColor } from './eventColors'
import {
  daysBetween,
  eventTimes,
  sameStart,
  sameTimes,
  timesProblem,
  zonedTimes,
  type EventTimes
} from './eventTimes'
import { addressesNotIn, readAddresses, withGuests } from './guests'
import { cleanReminders, isReminder, reminderMinutes, splitReminder } from './reminders'
import {
  canMoveBy,
  repeatForm,
  ruleProblem,
  sameRepeat,
  wantedRule,
  type RepeatForm,
  type RuleProblem
} from './repeatRules'

/** `default`: what the calendar does by itself · `none`: no notification at all. */
export type ReminderMode = 'default' | 'custom' | 'none'

/** Shown by this app, or sent by Google Calendar. */
export type ReminderWay = 'popup' | 'email'

/** One notification as it is typed. */
export interface ReminderRow {
  way: ReminderWay
  amount: string
  unit: ReminderUnit
}

/** The details of an event as the editor shows them. */
export interface EventForm extends RepeatForm {
  summary: string
  times: EventTimes
  location: string
  /** It has a video call: the one it had, else a new Google Meet. */
  meet: boolean
  guests: readonly EventGuest[]
  /** An address that is being typed. */
  guestText: string
  /** Google Calendar tells the guests about the changes. */
  notifyGuests: boolean
  /** The user's own answer to an invitation; null: none yet. */
  answer: InvitationAnswer | null
  reminderMode: ReminderMode
  reminders: ReminderRow[]
  showAs: EventShowAs
  visibility: EventVisibility | 'default'
  color: EventColor | 'default'
  description: string
  /** What the user chose to change; {@link scopeChoice} says what a save does change. */
  scope: SeriesScope
}

export const NEW_REMINDER: ReminderRow = { way: 'popup', amount: '30', unit: 'minutes' }

/** Notifications of one kind as rows of the form. */
const rowsOf = (way: ReminderWay, reminders: readonly number[] = []): ReminderRow[] =>
  cleanReminders(reminders).map((minutes) => {
    const { amount, unit } = splitReminder(minutes)
    return { way, amount: String(amount), unit }
  })

export function eventForm(event: CalendarEventDTO): EventForm {
  const times = eventTimes(event)
  const reminders = [...rowsOf('popup', event.reminders), ...rowsOf('email', event.emailReminders)]
  return {
    summary: event.summary,
    times,
    ...repeatForm(event, times.startDate),
    location: event.location ?? '',
    meet: event.meetUrl !== undefined,
    guests: event.guests ?? [],
    guestText: '',
    notifyGuests: false,
    answer: INVITATION_ANSWERS.find((answer) => answer === event.myResponse) ?? null,
    reminderMode: reminders.length ? 'custom' : event.reminders ? 'none' : 'default',
    reminders,
    showAs: event.showAs === 'free' ? 'free' : 'busy',
    visibility: event.visibility ?? 'default',
    color: isEventColor(event.color) ? event.color : 'default',
    description: event.description ?? '',
    scope: 'occurrence'
  }
}

/** Another repetition than the event has. */
export const repeatsAnew = (event: CalendarEventDTO, form: EventForm): boolean =>
  !sameRepeat(form, eventForm(event))

export interface ScopeChoice {
  /** What saving the form changes: the occurrence that is open, that one and the later ones, or all of them. */
  scope: SeriesScope
  /** What can be chosen: another repetition is never one for a single occurrence. */
  possible: readonly SeriesScope[]
}

/** Which occurrences a change is for; null for an event that is not one of several. */
export function scopeChoice(event: CalendarEventDTO, form: EventForm): ScopeChoice | null {
  if (!isOccurrence(event)) return null
  const possible = SERIES_SCOPES.filter((scope) => {
    if (scope === 'occurrence') return !repeatsAnew(event, form)
    // A series is cut in two by its rule, which has to be known for that.
    return scope === 'series' || form.repeat !== 'custom'
  })
  return { scope: possible.includes(form.scope) ? form.scope : 'series', possible }
}

/** Choosing "Tự chọn" starts with one notification, 30 minutes before. */
export function withReminderMode(form: EventForm, mode: ReminderMode): EventForm {
  const reminders = mode === 'custom' && !form.reminders.length ? [NEW_REMINDER] : form.reminders
  return { ...form, reminderMode: mode, reminders }
}

export const canAddReminder = (form: EventForm): boolean => form.reminders.length < MAX_REMINDERS

/** Minutes of a typed notification; null when it is not one the calendar accepts. */
export function rowMinutes(row: ReminderRow): number | null {
  if (!/^\d{1,5}$/.test(row.amount.trim())) return null
  const minutes = reminderMinutes({ amount: Number(row.amount.trim()), unit: row.unit })
  return isReminder(minutes) ? minutes : null
}

/** The guests of the form, with an address that is typed but was not added yet. */
export const formGuests = (event: CalendarEventDTO, form: EventForm): EventGuest[] =>
  withGuests(form.guests, readAddresses(form.guestText).addresses, event.guests)

/** A missing date or time, an end before the start, another day for occurrences that cannot go there together. */
export type TimesProblem = 'time' | 'order' | 'day'

/**
 * What keeps the form from being saved: no title, times or a repetition that cannot be, an address that is none, too
 * many new guests, a notification the calendar does not accept.
 */
export type FormProblem = 'name' | TimesProblem | RuleProblem | 'guest' | 'guests' | 'reminder'

function whenProblem(event: CalendarEventDTO, form: EventForm): TimesProblem | null {
  const before = eventTimes(event)
  if (sameTimes(form.times, before)) return null
  const found = timesProblem(form.times, event.start.timeZone)
  if (found) return found
  const isAlone = scopeChoice(event, form)?.scope === 'occurrence' || repeatsAnew(event, form)
  const days = daysBetween(before.startDate, form.times.startDate)
  return isAlone || canMoveBy(days, event) ? null : 'day'
}

/** The first one, from the top of the form. What was not changed is never one. */
export function formProblem(event: CalendarEventDTO, form: EventForm): FormProblem | null {
  if (form.summary.trim() === '') return 'name'
  const when = whenProblem(event, form)
  if (when) return when
  const rule = repeatsAnew(event, form) ? ruleProblem(form, form.times.startDate) : null
  if (rule) return rule
  if (readAddresses(form.guestText).rest) return 'guest'
  if (addressesNotIn(formGuests(event, form), event.guests ?? []).length > MAX_GUESTS_AT_ONCE)
    return 'guests'
  if (form.reminderMode === 'custom' && form.reminders.some((row) => rowMinutes(row) === null))
    return 'reminder'
  return null
}

/** Other times than `before`: both ends when the event starts at another one, else the end alone. */
function timesPatch(times: EventTimes, before: EventTimes, timeZone: string): UpdateEventInput {
  if (sameTimes(times, before)) return {}
  const { allDay, start, end } = zonedTimes(times, timeZone)
  return {
    ...(sameStart(times, before) ? {} : { start: start.date ?? start.dateTime }),
    end: end.date ?? end.dateTime,
    ...(allDay || before.allDay ? { allDay } : {})
  }
}

/** The notifications a form asks for, by their kind; null: the calendar's default. */
function askedReminders({
  reminderMode,
  reminders
}: EventForm): Record<ReminderWay, number[]> | null {
  if (reminderMode === 'default') return null
  const rows = reminderMode === 'custom' ? reminders : []
  const by = (way: ReminderWay): number[] =>
    cleanReminders(rows.filter((row) => row.way === way).map(rowMinutes))
  return { popup: by('popup'), email: by('email') }
}

/** Each kind only when it is another than `before`; the default of the calendar stands for both. */
function remindersPatch(form: EventForm, before: EventForm): UpdateEventInput {
  const [asked, had] = [askedReminders(form), askedReminders(before)]
  if (!asked) return had ? { reminders: null } : {}
  return {
    ...(asked.popup.join() === had?.popup.join() ? {} : { reminders: asked.popup }),
    ...(asked.email.join() === (had?.email ?? []).join() ? {} : { emailReminders: asked.email })
  }
}

/**
 * What to send to the calendar for a form that passed {@link formProblem}: only the fields that differ from the
 * event, and which occurrences they are meant for. An empty object: nothing was changed.
 */
export function eventPatch(event: CalendarEventDTO, form: EventForm): UpdateEventInput {
  const before = eventForm(event)
  const patch: UpdateEventInput = {}
  const summary = form.summary.trim()
  if (summary !== before.summary) patch.summary = summary
  Object.assign(patch, timesPatch(form.times, before.times, event.start.timeZone))

  if (!sameRepeat(form, before)) {
    const rule = wantedRule(form, form.times.startDate)
    // "Every week" and no more is said in one word.
    patch.repeat = rule && Object.keys(rule).length === 1 ? rule.every : rule
  }

  const location = form.location.trim()
  if (location !== before.location) patch.location = location || null
  if (form.meet !== before.meet) patch.meet = form.meet

  const guests = formGuests(event, form)
  const [added, removed] = [
    addressesNotIn(guests, before.guests),
    addressesNotIn(before.guests, guests)
  ]
  if (added.length) patch.addGuests = added
  if (removed.length) patch.removeGuests = removed
  if (form.answer && form.answer !== before.answer) patch.response = form.answer

  Object.assign(patch, remindersPatch(form, before))
  if (form.showAs !== before.showAs) patch.showAs = form.showAs
  if (form.visibility !== before.visibility)
    patch.visibility = form.visibility === 'default' ? null : form.visibility
  if (form.color !== before.color) patch.color = form.color === 'default' ? null : form.color

  // A description keeps its line breaks and spaces; one of only spaces is none.
  const description = form.description.trim() === '' ? '' : form.description
  if (description !== before.description) patch.description = description || null

  if (Object.keys(patch).length === 0) return patch
  if (form.notifyGuests && hasGuests(event, form)) patch.notifyGuests = true
  const scope = scopeChoice(event, form)?.scope ?? 'occurrence'
  if (scope !== 'occurrence') patch.scope = scope
  return patch
}

/** Somebody else is, was or will be invited, and can be told about a change. */
export const hasGuests = (event: CalendarEventDTO, form: EventForm): boolean =>
  !!event.guests?.length || formGuests(event, form).length > 0
