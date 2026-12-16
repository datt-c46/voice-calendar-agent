import {
  EVENT_REPEATS,
  MAX_REPEAT_COUNT,
  MAX_REPEAT_INTERVAL,
  WEEKDAYS,
  type CalendarEventDTO,
  type EventRepeat,
  type RepeatRule,
  type Weekday,
  type WeekOfMonth
} from '../../../shared/backend'
import { text } from '../../../shared/i18n'
import { formatEventDate } from './eventFormat'
import { addDays, addMonths, daysInMonth, isDate, weekdayOf } from './eventTimes'

const WORKDAYS: readonly Weekday[] = WEEKDAYS.slice(0, 5)

const isRepeat = (value: unknown): value is EventRepeat =>
  (EVENT_REPEATS as readonly unknown[]).includes(value)

type Repetition = Pick<CalendarEventDTO, 'repeat' | 'repeatRule'>

/** The rule an event repeats by; `custom`: one the app does not know; null: it happens once. */
export function ruleOf({ repeat, repeatRule }: Repetition): RepeatRule | 'custom' | null {
  if (!repeat) return null
  if (repeatRule && isRepeat(repeatRule.every)) return repeatRule
  return isRepeat(repeat) ? { every: repeat } : 'custom'
}

/** "2 tuần một lần vào Th 2, Th 4, đến 30/06/2027". */
export function ruleText(rule: RepeatRule): string {
  const { every, interval = 1, days = [], week, until, count } = rule
  const { event: t } = text()
  let words = interval > 1 ? t.repeatEvery(interval, every) : t.repeats[every]
  if (every === 'weekly' && interval === 1 && days.join() === WORKDAYS.join())
    words = t.repeats.workdays
  else if (every === 'weekly' && days.length)
    words = t.repeatOn(words, days.map((day) => t.weekdays[day]).join(', '))
  else if (every === 'monthly' && days.length && week !== undefined)
    words = t.repeatOn(words, t.weekdayOfMonth(days[0], week))
  if (until !== undefined) return t.repeatUntil(words, formatEventDate(until))
  return count === undefined ? words : t.repeatTimes(words, count)
}

/** How an event repeats, in words; "Có lặp lại" for a rule the app does not know, null for an event that happens once. */
export function repeatText(event: Repetition): string | null {
  const rule = ruleOf(event)
  return rule === 'custom' ? text().event.repeats.custom : rule && ruleText(rule)
}

/** A repetition of the user's own, as it is chosen and typed. */
export interface RuleForm {
  every: EventRepeat
  interval: string
  /** Weekly: on these days; none: on the weekday the event starts on, whichever that comes to be. */
  days: readonly Weekday[]
  /** Monthly: on the date the event starts on, or on its weekday: the first to fourth one, or the last. */
  inMonth: 'date' | 'week' | 'last'
  end: 'never' | 'until' | 'count'
  until: string
  count: string
}

const WEEKLY: RuleForm = {
  every: 'weekly',
  interval: '1',
  days: [],
  inMonth: 'date',
  end: 'never',
  until: '',
  count: '10'
}

/** `own`: the user's own rule; `custom`: one the app does not know, which is shown and never sent. */
export type RepeatChoice = 'none' | EventRepeat | 'workdays' | 'own' | 'custom'
/** The ones to choose from, as the form lists them. */
export const REPEAT_CHOICES = ['none', ...EVENT_REPEATS, 'workdays', 'own'] as const

export interface RepeatForm {
  repeat: RepeatChoice
  /** What was set as the own rule: it stays while something else is chosen. null: nothing yet. */
  rule: RuleForm | null
}

/** What is chosen, as a rule; null: the event happens once. */
function chosenRule({ repeat, rule }: RepeatForm): RuleForm | null {
  if (repeat === 'own') return rule ?? WEEKLY
  if (repeat === 'workdays') return { ...WEEKLY, days: WORKDAYS }
  return isRepeat(repeat) ? { ...WEEKLY, every: repeat } : null
}

/** What a rule says, whatever day it starts on and however its numbers were typed. */
function told(rule: RuleForm | null): string {
  if (!rule) return ''
  const { every, interval, days, inMonth, end, until, count } = rule
  const on = every === 'weekly' ? days.join() : every === 'monthly' ? inMonth : ''
  const last = end === 'until' ? until : end === 'count' ? Number(count) : ''
  return [every, Number(interval), on, end, last].join(' ')
}

export const sameRepeat = (a: RepeatForm, b: RepeatForm): boolean =>
  (a.repeat === 'custom') === (b.repeat === 'custom') && told(chosenRule(a)) === told(chosenRule(b))

/** The only weekday of a rule is not named when the event starts on it: it then goes along with the start. */
const ownDays = (days: readonly Weekday[], startDate: string): readonly Weekday[] =>
  days.length === 1 && isDate(startDate) && days[0] === weekdayOf(startDate) ? [] : days

/** How the form shows the repetition of an event that starts on `startDate`. */
export function repeatForm(event: Repetition, startDate: string): RepeatForm {
  const known = ruleOf(event)
  if (known === null || known === 'custom') return { repeat: known ?? 'none', rule: null }
  const { every, interval = 1, days = [], week, until, count } = known
  const rule: RuleForm = {
    every,
    interval: String(interval),
    days: every === 'weekly' ? ownDays(days, startDate) : [],
    inMonth: week === undefined ? 'date' : week === -1 ? 'last' : 'week',
    end: until !== undefined ? 'until' : count !== undefined ? 'count' : 'never',
    until: until ?? WEEKLY.until,
    count: count === undefined ? WEEKLY.count : String(count)
  }
  const simple = REPEAT_CHOICES.find(
    (repeat) => repeat !== 'own' && told(chosenRule({ repeat, rule: null })) === told(rule)
  )
  return simple ? { repeat: simple, rule: null } : { repeat: 'own', rule }
}

/** The own rule starts from what was chosen before: every week when that was nothing. */
export const withRepeat = (form: RepeatForm, repeat: RepeatChoice): RepeatForm => ({
  repeat,
  rule: form.rule ?? (repeat === 'own' ? (chosenRule(form) ?? WEEKLY) : null)
})

/** The days that are ticked for a weekly rule. */
export const tickedDays = ({ days }: RuleForm, startDate: string): readonly Weekday[] =>
  days.length || !isDate(startDate) ? days : [weekdayOf(startDate)]

/** Ticks a day, or takes it off; the last one stays, for the event has to be on some day. */
export function withDay(rule: RuleForm, day: Weekday, startDate: string): RuleForm {
  const ticked = tickedDays(rule, startDate)
  const days = WEEKDAYS.filter((one) => (one === day) !== ticked.includes(one))
  return days.length ? { ...rule, days: ownDays(days, startDate) } : rule
}

/** How many months on an end is first set, so that a few times are left. */
const MONTHS_UNTIL: Readonly<Record<EventRepeat, number>> = {
  daily: 1,
  weekly: 3,
  monthly: 12,
  yearly: 60
}

export function withEnd(rule: RuleForm, end: RuleForm['end'], startDate: string): RuleForm {
  const needsDate = end === 'until' && !rule.until && isDate(startDate)
  return {
    ...rule,
    end,
    until: needsDate ? addMonths(startDate, MONTHS_UNTIL[rule.every]) : rule.until
  }
}

const isInLastWeek = (date: string): boolean => Number(date.slice(8)) + 7 > daysInMonth(date)

/** Which one of its weekday in the month a date is, 1 to 5. */
const numberInMonth = (date: string): number => Math.ceil(Number(date.slice(8)) / 7)

/** What a monthly rule can be on when the event starts on `date`: a fifth Monday is only the last one. */
export const monthChoices = (date: string): RuleForm['inMonth'][] =>
  (['date', 'week', 'last'] as const).filter((on) =>
    on === 'week' ? numberInMonth(date) < 5 : on === 'date' || isInLastWeek(date)
  )

/** "The third Wednesday" of a month. */
interface WeekdayInMonth {
  day: Weekday
  week: WeekOfMonth
}

/** Which one a date is: the last one when that is asked for, and for a fifth one. */
export function weekdayInMonth(date: string, on: 'week' | 'last'): WeekdayInMonth {
  const number = numberInMonth(date)
  const isLast = number === 5 || (on === 'last' && isInLastWeek(date))
  return { day: weekdayOf(date), week: isLast ? -1 : (number as WeekOfMonth) }
}

/** The date it is in the month of `date`. */
export function dateInMonth(date: string, { day, week }: WeekdayInMonth): string {
  const first = `${date.slice(0, 8)}01`
  const ahead = (WEEKDAYS.indexOf(day) - WEEKDAYS.indexOf(weekdayOf(first)) + 7) % 7
  const fifth = addDays(first, ahead + 28)
  const last = fifth.slice(0, 7) === first.slice(0, 7) ? fifth : addDays(fifth, -7)
  return week === -1 ? last : addDays(first, ahead + (week - 1) * 7)
}

/** What the form asks for, for an event that starts on `startDate`; null: that it happens once. */
export function wantedRule(form: RepeatForm, startDate: string): RepeatRule | null {
  const rule = chosenRule(form)
  if (!rule) return null
  const { every, days, inMonth, end, until } = rule
  const interval = Number(rule.interval)
  const wanted: RepeatRule = { every }
  if (interval > 1) wanted.interval = interval
  if (every === 'weekly' && days.length) wanted.days = [...days]
  if (every === 'monthly' && inMonth !== 'date') {
    const { day, week } = weekdayInMonth(startDate, inMonth)
    wanted.days = [day]
    wanted.week = week
  }
  if (end === 'until') wanted.until = until
  if (end === 'count') wanted.count = Number(rule.count)
  return wanted
}

/**
 * Where a weekly rule begins when `startDate` is none of its days: the calendar then moves the event to the first one.
 * null: it begins on `startDate`.
 */
export function firstDay(rule: RepeatRule | null, startDate: string): string | null {
  const { every, days = [] } = rule ?? {}
  if (every !== 'weekly' || !days.length || days.includes(weekdayOf(startDate))) return null
  const week = [1, 2, 3, 4, 5, 6].map((ahead) => addDays(startDate, ahead))
  return week.find((date) => days.includes(weekdayOf(date))) ?? null
}

/**
 * Whether all occurrences can go so many days on together. Not by a rule the app does not know, and not when some would
 * come into a week that the rule leaves out: every other Saturday and Sunday, a day later.
 */
export function canMoveBy(days: number, event: Repetition): boolean {
  const rule = ruleOf(event)
  if (!days || !rule) return true
  if (rule === 'custom') return false
  const { every, interval = 1, days: on = [] } = rule
  if (every !== 'weekly' || interval === 1) return true
  const weeks = on.map((day) => Math.floor((WEEKDAYS.indexOf(day) + days) / 7))
  return new Set(weeks).size <= 1
}

/** A whole number from 1 to `max`, as it is typed. */
const isUpTo = (max: number, typed: string): boolean =>
  /^\d{1,3}$/.test(typed.trim()) && Number(typed) >= 1 && Number(typed) <= max

/** What is wrong with an own rule: how often, its last day, or how many times. */
export type RuleProblem = 'interval' | 'until' | 'count'

export function ruleProblem(form: RepeatForm, startDate: string): RuleProblem | null {
  const rule = chosenRule(form)
  if (!rule) return null
  if (!isUpTo(MAX_REPEAT_INTERVAL, rule.interval)) return 'interval'
  if (rule.end === 'count' && !isUpTo(MAX_REPEAT_COUNT, rule.count)) return 'count'
  if (rule.end !== 'until') return null
  const first = firstDay(wantedRule(form, startDate), startDate) ?? startDate
  return isDate(rule.until) && rule.until >= first ? null : 'until'
}
