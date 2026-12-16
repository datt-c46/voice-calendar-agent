import type { AgentChoiceDTO } from '../../../shared/backend'
import { text } from '../../../shared/i18n'

/** What a "which event?" question shows next to its answer buttons. */
export interface QuestionText {
  /** The question line ("Có 3 lịch có thể phù hợp, bạn muốn xóa lịch nào?"). */
  question: string
  /** The closing hint ('Bạn bấm chọn hoặc nói "số 1", "số 2"… nhé.'), when there is one. */
  hint?: string
}

const NUMBERED = /^\d{1,2}\.\s/

/**
 * The agent writes its question, one "n. …" line per option, then sometimes a hint. With the buttons on screen the
 * numbered lines repeat them, so only the question and the hint are shown.
 */
export function questionText(message: string): QuestionText {
  const lines = message.split('\n')
  const first = lines.findIndex((line) => NUMBERED.test(line))
  if (first <= 0) return { question: message }
  let end = first
  while (end < lines.length && NUMBERED.test(lines[end] ?? '')) end++
  const question = lines.slice(0, first).join('\n').trim()
  const hint = lines.slice(end).join('\n').trim()
  return hint ? { question, hint } : { question }
}

/** The question is "into what?": it offers the colours, notifications, repetitions or details there are. */
export function asksValue(choices: readonly AgentChoiceDTO[]): boolean {
  return choices.some((c) => c.kind === 'value')
}

/**
 * The question is "when should the event start?": it offers starts (or, late in the day, only the cancel) and takes
 * any other time from a date and time picker.
 */
export function asksTime(choices: readonly AgentChoiceDTO[]): boolean {
  return !asksValue(choices) && !choices.some((c) => c.kind === 'event')
}

const two = (n: number): string => String(n).padStart(2, '0')

/** The earliest value the picker takes, in its own form ("2026-12-17T15:30", local time): now. */
export function pickerMin(now: Date): string {
  const date = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
  return `${date}T${two(now.getHours())}:${two(now.getMinutes())}`
}

/**
 * What a picked date and time is sent as (and shown as the user's message): "2026-12-17T15:30" ⇒
 * "17/12/2026 15:30", which the server reads in every language. null while the value is incomplete.
 */
export function pickedTimeText(value: string): string | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value)
  if (!parts) return null
  const [, year, month, day, hour, minute] = parts
  return `${day}/${month}/${year} ${hour}:${minute}`
}

/** Option number (1-based) of an event button. */
function numberOf(choices: readonly AgentChoiceDTO[], choice: AgentChoiceDTO): number {
  return choices.filter((c) => c.kind === 'event').indexOf(choice) + 1
}

/**
 * The text sent (and shown as the user's message) for the picked buttons: "Số 2: Họp với Lan (…)" for one,
 * "Số 1, 3" for several, the label for "Hủy", an offered start ("Ngày mai 09:00") and a value ("Đỏ").
 */
export function choiceText(
  choices: readonly AgentChoiceDTO[],
  picked: readonly AgentChoiceDTO[]
): string {
  const cancel = picked.find((c) => c.kind === 'cancel')
  if (cancel) return cancel.label
  const [only] = picked
  if (picked.length === 1 && only) {
    const n = numberOf(choices, only)
    return n > 0 ? text().choices.number(String(n), only.label) : only.label
  }
  const numbers = picked.map((c) => numberOf(choices, c)).filter((n) => n > 0)
  return text().choices.number(numbers.sort((a, b) => a - b).join(', '))
}

/** The `choice` field for the picked buttons: one id, or the list of them. */
export function choiceIdsOf(picked: readonly AgentChoiceDTO[]): string | string[] {
  const cancel = picked.find((c) => c.kind === 'cancel')
  if (cancel) return cancel.id
  const [only] = picked
  return picked.length === 1 && only ? only.id : picked.map((c) => c.id)
}
