import {
  EMAIL_RE,
  EVENT_COLORS,
  EVENT_REPEATS,
  EVENT_VISIBILITIES,
  INVITATION_ANSWERS,
  MAX_EMAIL,
  MAX_GUESTS_AT_ONCE,
  MAX_REMINDER_MINUTES,
  MAX_REMINDERS,
  MAX_REPEAT_COUNT,
  MAX_REPEAT_INTERVAL,
  SERIES_SCOPES,
  WEEKDAYS,
  WEEKS_OF_MONTH,
  type EventRepeat,
  type RepeatRule,
  type UpdateEventInput,
  type Weekday
} from '../../shared/backend'
import { ApiError } from './http'

/** Lengths the server accepts (voice-backend EVENT_TEXT_LIMITS). */
const MAX_SUMMARY = 500
const MAX_LOCATION = 500
const MAX_DESCRIPTION = 8000
const EVENT_ID = /^[\w.@-]{1,1024}$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
const INSTANT = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/

function invalid(message: string): never {
  throw new ApiError(400, 'VALIDATION_ERROR', message)
}

export function eventId(value: unknown): string {
  return typeof value === 'string' && EVENT_ID.test(value) ? value : invalid('Invalid event id')
}

function oneOf<T extends string | number>(value: unknown, known: readonly T[], what: string): T {
  const found = known.find((item) => item === value)
  return found ?? invalid(`Invalid ${what}`)
}

const yesOrNo = (value: unknown, what: string): boolean =>
  typeof value === 'boolean' ? value : invalid(`Invalid ${what}`)

const isWhole = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

const wholeNumber = (value: unknown, min: number, max: number, what: string): number =>
  isWhole(value, min, max) ? value : invalid(`Invalid ${what}`)

/** A text of at most `max` characters; null takes the text away. */
function clearableText(value: unknown, max: number, what: string): string | null {
  if (value === null) return null
  return typeof value === 'string' && value.length <= max ? value : invalid(`Invalid ${what}`)
}

/** A day of the calendar, which 30 February is not. */
function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !DAY.test(value)) return false
  const at = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(value)
}

const isInstant = (value: unknown): value is string =>
  typeof value === 'string' && isDay(INSTANT.exec(value)?.[1]) && !Number.isNaN(Date.parse(value))

/** Days go with `allDay: true` and hours without it, and an event ends after it starts. */
function checkTimes({ start, end, allDay }: UpdateEventInput): void {
  for (const value of [start, end])
    if (value !== undefined && isDay(value) !== (allDay === true)) invalid('Invalid time')
  if (allDay === false && start === undefined) invalid('Invalid time')
  if (start !== undefined && end !== undefined && Date.parse(end) <= Date.parse(start))
    invalid('The end must be after the start')
}

function reminders(value: unknown): number[] {
  const valid =
    Array.isArray(value) &&
    value.length <= MAX_REMINDERS &&
    value.every((minutes) => isWhole(minutes, 0, MAX_REMINDER_MINUTES))
  return valid ? [...new Set(value)] : invalid('Invalid notifications')
}

function weekdays(value: unknown): Weekday[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > WEEKDAYS.length)
    return invalid('Invalid repeat days')
  const days = value.map((day) => oneOf(day, WEEKDAYS, 'repeat days'))
  return WEEKDAYS.filter((day) => days.includes(day))
}

/** Days belong to a week; one weekday and which one of the month to a month. */
function daysFit({ every, days, week }: RepeatRule): boolean {
  if (every === 'weekly') return week === undefined
  return every === 'monthly' && week !== undefined ? days?.length === 1 : !days && !week
}

/** "Every two weeks on Monday and Friday, ten times", without anything that says nothing. */
function repeatRule(input: unknown): RepeatRule {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid('Invalid repeat')
  const { every, interval, days, week, until, count, ...others } = input as Record<string, unknown>
  const rule: RepeatRule = { every: oneOf(every, EVENT_REPEATS, 'repeat') }
  if (interval !== undefined)
    rule.interval = wholeNumber(interval, 2, MAX_REPEAT_INTERVAL, 'repeat interval')
  if (days !== undefined) rule.days = weekdays(days)
  if (week !== undefined) rule.week = oneOf(week, WEEKS_OF_MONTH, 'repeat week')
  if (until !== undefined) rule.until = isDay(until) ? until : invalid('Invalid repeat end')
  if (count !== undefined) rule.count = wholeNumber(count, 1, MAX_REPEAT_COUNT, 'repeat end')
  const twoEnds = rule.until !== undefined && rule.count !== undefined
  if (Object.keys(others).length > 0 || !daysFit(rule) || twoEnds) return invalid('Invalid repeat')
  return rule
}

const repeat = (value: unknown): EventRepeat | RepeatRule =>
  typeof value === 'string' ? oneOf(value, EVENT_REPEATS, 'repeat') : repeatRule(value)

/** E-mail addresses, each once. */
function addresses(value: unknown): string[] {
  const valid =
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= MAX_GUESTS_AT_ONCE &&
    value.every(
      (email) => typeof email === 'string' && email.length <= MAX_EMAIL && EMAIL_RE.test(email)
    )
  return valid ? [...new Set(value)] : invalid('Invalid guests')
}

/** These say whom a change is for, not what it changes. */
const ABOUT_THE_CHANGE: ReadonlySet<string> = new Set(['scope', 'notifyGuests'])

/** Builds an allowlisted patch of an event's details: fields that are left out keep their value on the server. */
export function eventPatch(input: unknown): UpdateEventInput {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid('Invalid event')
  const patch: UpdateEventInput = {}
  for (const [key, value] of Object.entries(input)) {
    switch (key) {
      case 'summary':
        if (typeof value !== 'string' || !value.trim() || value.trim().length > MAX_SUMMARY)
          return invalid('Invalid title')
        patch.summary = value.trim()
        break
      case 'location':
        patch.location = clearableText(value, MAX_LOCATION, 'location')
        break
      case 'description':
        patch.description = clearableText(value, MAX_DESCRIPTION, 'description')
        break
      case 'start':
      case 'end':
        patch[key] = isDay(value) || isInstant(value) ? value : invalid('Invalid time')
        break
      case 'allDay':
        patch.allDay = yesOrNo(value, 'time')
        break
      case 'reminders':
        patch.reminders = value === null ? null : reminders(value)
        break
      case 'emailReminders':
        patch.emailReminders = reminders(value)
        break
      case 'repeat':
        patch.repeat = value === null ? null : repeat(value)
        break
      case 'color':
        patch.color = value === null ? null : oneOf(value, EVENT_COLORS, 'tag')
        break
      case 'showAs':
        patch.showAs = oneOf(value, ['busy', 'free'] as const, 'status')
        break
      case 'visibility':
        patch.visibility = value === null ? null : oneOf(value, EVENT_VISIBILITIES, 'visibility')
        break
      case 'addGuests':
      case 'removeGuests':
        patch[key] = addresses(value)
        break
      case 'meet':
        patch.meet = yesOrNo(value, 'video call')
        break
      case 'response':
        patch.response = oneOf(value, INVITATION_ANSWERS, 'answer')
        break
      case 'notifyGuests':
        patch.notifyGuests = yesOrNo(value, 'guest e-mails')
        break
      case 'scope':
        patch.scope = oneOf(value, SERIES_SCOPES, 'scope')
        break
      default:
        return invalid('Unknown event field')
    }
  }
  checkTimes(patch)
  if ((patch.reminders?.length ?? 0) + (patch.emailReminders?.length ?? 0) > MAX_REMINDERS)
    return invalid('Invalid notifications')
  if (Object.keys(patch).every((key) => ABOUT_THE_CHANGE.has(key)))
    return invalid('Nothing to save')
  return patch
}
