import { MAX_REMINDER_MINUTES, MAX_REMINDERS, type ReminderUnit } from '../../../shared/backend'
import { text } from '../../../shared/i18n'

/** Minutes in each unit, largest first. */
export const REMINDER_UNIT_MINUTES: ReadonlyArray<readonly [ReminderUnit, number]> = [
  ['weeks', 10_080],
  ['days', 1440],
  ['hours', 60],
  ['minutes', 1]
]

export interface ReminderAmount {
  amount: number
  unit: ReminderUnit
}

const minutesOf = (unit: ReminderUnit): number =>
  REMINDER_UNIT_MINUTES.find(([known]) => known === unit)?.[1] ?? 1

/** 90 → 90 minutes, 120 → 2 hours, 1440 → 1 day: the largest unit that leaves nothing over. */
export function splitReminder(minutes: number): ReminderAmount {
  for (const [unit, size] of REMINDER_UNIT_MINUTES) {
    if (minutes >= size && minutes % size === 0) return { amount: minutes / size, unit }
  }
  return { amount: Math.max(0, minutes), unit: 'minutes' }
}

export function reminderMinutes({ amount, unit }: ReminderAmount): number {
  return amount * minutesOf(unit)
}

/** A notification the calendar accepts: whole minutes, from the start itself to 4 weeks before. */
export const isReminder = (minutes: unknown): minutes is number =>
  typeof minutes === 'number' &&
  Number.isInteger(minutes) &&
  minutes >= 0 &&
  minutes <= MAX_REMINDER_MINUTES

/** The notifications as the calendar stores them: valid ones, each once, the nearest to the start first. */
export function cleanReminders(reminders: readonly unknown[]): number[] {
  return [...new Set(reminders.filter(isReminder))].sort((a, b) => a - b).slice(0, MAX_REMINDERS)
}

/** "30 phút trước", "1 day before"; at the start itself: "Đúng giờ bắt đầu". */
export function reminderText(minutes: number): string {
  const { event } = text()
  if (minutes <= 0) return event.atStart
  const { amount, unit } = splitReminder(minutes)
  return event.before(amount, unit)
}

/** All notifications of an event in one line; an empty list: "Không nhắc". */
export function remindersText(reminders: readonly number[]): string {
  const clean = cleanReminders(reminders)
  return clean.length ? clean.map(reminderText).join(', ') : text().event.noReminder
}

/** The e-mails Google Calendar sends before an event, in one line: "Email 1 ngày trước". */
export function emailsText(reminders: readonly number[]): string {
  const when = cleanReminders(reminders).map(reminderText).join(', ')
  return text().event.emailAt(when.charAt(0).toLowerCase() + when.slice(1))
}
