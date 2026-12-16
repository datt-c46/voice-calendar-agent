/**
 * Has the conversations of `docs/demo-scenarios.md` with a real voice-backend and checks every answer, and the calendar
 * after each of them. It signs in as a user of its own through dev login (AUTH_DEV_LOGIN_ENABLED=true), whose calendar
 * is kept by the server: no Google Calendar is touched. That user's events are deleted before and after.
 *
 *   pnpm demo:check                as typed
 *   pnpm demo:check --voice        as spoken: no commas, as speech recognition writes it, and "có" to every new event
 *   pnpm demo:check --write        only writes the conversations into the document
 *
 * The server is DEMO_BACKEND_URL, else VOICE_BACKEND_URL, else http://localhost:4000.
 */
import { setTimeout as sleep } from 'node:timers/promises'
import { dayAndHour, DEMO_TIME_ZONE, says, withDays } from './days'
import { writeScenarios } from './document'
import { type DemoLanguage, type DemoScenario, type DemoStep, SCENARIOS } from './scenarios'

const DEMO_USER = 'demo-check@example.com'
const YES: Record<DemoLanguage, string> = { vi: 'có', en: 'yes', zh: '好的' }
const COLORS: Record<string, string> = { tomato: 'màu đỏ', basil: 'màu xanh lá' }
/** Longer than any conversation of the demo looks ahead. */
const AHEAD_MS = 60 * 86_400_000

type Reply = {
  message: string
  intent: string
  conversationId: string
  pendingAction?: unknown
  choices?: { id: string; label: string }[]
}
type CalendarEvent = {
  id: string
  seriesId?: string
  summary: string
  start: { dateTime: string }
  end: { dateTime: string }
  location?: string
  description?: string
  color?: string
  reminders?: number[]
}

const options = new Set(process.argv.slice(2))
const voice = options.has('--voice')
const server =
  process.env['DEMO_BACKEND_URL'] ?? process.env['VOICE_BACKEND_URL'] ?? 'http://localhost:4000'
const api = `${server.replace(/\/+$/, '')}/api/v1`
let token = ''

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  for (;;) {
    const response = await fetch(`${api}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    })
    const text = await response.text()
    if (response.ok) return (text ? JSON.parse(text) : null) as T
    if (response.status !== 429)
      throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 300)}`)
    await sleep(1000 * Number(response.headers.get('retry-after') ?? 5))
  }
}

async function eventsToCome(): Promise<CalendarEvent[]> {
  const query = new URLSearchParams({
    timeMin: new Date().toISOString(),
    timeMax: new Date(Date.now() + AHEAD_MS).toISOString(),
    timeZone: DEMO_TIME_ZONE,
    maxResults: '250'
  })
  return (await call<{ items: CalendarEvent[] }>('GET', `/calendar/events?${query}`)).items
}

async function clearCalendar(): Promise<void> {
  const ids = new Set((await eventsToCome()).map(({ id, seriesId }) => seriesId ?? id))
  for (const id of ids) await call('DELETE', `/calendar/events/${encodeURIComponent(id)}`)
}

/** The calendar as the document lists it. */
function described(events: CalendarEvent[]): string[] {
  const lessons = events.filter(({ seriesId }) => seriesId !== undefined)
  const lines = events
    .filter(({ seriesId }) => seriesId === undefined)
    .map((event) => {
      const start = dayAndHour(event.start.dateTime)
      const details = [
        event.location,
        event.reminders?.length ? `nhắc trước ${event.reminders.join(', ')} phút` : undefined,
        event.color && (COLORS[event.color] ?? event.color),
        event.description && `ghi chú: ${event.description.replaceAll('\n', ' / ')}`
      ].filter(Boolean)
      const when = `${start.day} ${start.hour} - ${dayAndHour(event.end.dateTime).hour}`
      return `${when} ${event.summary}${details.length > 0 ? ` (${details.join(', ')})` : ''}`
    })
  const [first] = lessons
  if (first) {
    const days = [
      ...new Set(
        lessons.map((event) => dayAndHour(event.start.dateTime).day.replace(/ [\d/]+$/, ''))
      )
    ]
    const order = ['Thứ Hai', 'Thứ Tư', 'Thứ Sáu']
    const named = days.sort((a, b) => order.indexOf(a) - order.indexOf(b))
    const hours = `${dayAndHour(first.start.dateTime).hour} - ${dayAndHour(first.end.dateTime).hour}`
    lines.push(
      `${hours} ${first.summary}, còn ${lessons.length} buổi vào ${named.slice(0, -1).join(', ')} và ${named.at(-1)}`
    )
  }
  return lines
}

/** One conversation; what went wrong in it. */
async function hold(
  { title, steps, calendar, language = 'vi' }: DemoScenario,
  number: number
): Promise<string[]> {
  const wrong: string[] = []
  await call('PATCH', '/me/settings', { language })
  console.log(`\n${number}. ${title}`)
  let last: Reply | undefined

  const send = async (text: string, choice?: string): Promise<Reply> => {
    const body = {
      text,
      timeZone: DEMO_TIME_ZONE,
      source: voice ? 'voice' : 'text',
      ...(choice ? { choice } : {}),
      ...(last ? { conversationId: last.conversationId } : {})
    }
    if (!choice) {
      const { request } = await call<{ request: unknown }>('POST', '/agent/device-prompt', body)
      if (request) wrong.push(`"${text}" needs a language model`)
    }
    last = await call<Reply>('POST', '/agent/command', body)
    return last
  }

  /** What was heard is read back before anything new is put on the calendar: "có". */
  const agreed = async (reply: Reply): Promise<string> => {
    const asks = voice && reply.intent === 'CREATE_EVENT' && reply.pendingAction && !reply.choices
    return asks ? (await send(YES[language])).message : reply.message
  }

  const take = async (step: DemoStep): Promise<string> => {
    if ('press' in step) {
      const button = last?.choices?.find(({ label }) => label.includes(step.press))
      if (!button) return `(no button "${step.press}")`
      return agreed(await send(button.label, button.id))
    }
    return agreed(await send(voice ? step.say.replaceAll(',', '') : step.say))
  }

  for (const step of steps) {
    const message = await take(step)
    const [expected = '', ...others] = [step.reply, ...(step.orElse ?? [])].map((text) =>
      withDays(text, new Date(), language)
    )
    const right = [expected, ...others].some((text) => says(message, text))
    console.log(` ${right ? '✓' : '✗'} ${'say' in step ? step.say : `[bấm ${step.press}]`}`)
    if (right) continue
    wrong.push(
      `"${'say' in step ? step.say : step.press}" was answered:\n${message}\n   instead of:\n${expected}`
    )
  }

  const found = described(await eventsToCome()).sort()
  const wanted = calendar.map((line) => withDays(line, new Date())).sort()
  if (found.join('\n') !== wanted.join('\n'))
    wrong.push(
      `the calendar holds:\n   ${found.join('\n   ')}\n   instead of:\n   ${wanted.join('\n   ')}`
    )
  for (const problem of wrong) console.log(`   ! ${problem}`)
  return wrong
}

async function main(): Promise<void> {
  if (options.has('--write')) {
    console.log(`Đã ghi ${writeScenarios()}`)
    return
  }
  token = (await call<{ accessToken: string }>('POST', '/auth/dev-login', { email: DEMO_USER }))
    .accessToken
  const { calendarProvider } = await call<{ calendarProvider: string }>('GET', '/me')
  if (calendarProvider !== 'local')
    throw new Error(`${DEMO_USER} has a Google Calendar; this check must not touch one`)
  await clearCalendar()
  const wrong: string[] = []
  try {
    for (const [index, scenario] of SCENARIOS.entries())
      wrong.push(...(await hold(scenario, index + 1)))
  } finally {
    await clearCalendar()
  }
  const sentences = SCENARIOS.reduce((sum, { steps }) => sum + steps.length, 0)
  console.log(`\n${SCENARIOS.length} kịch bản, ${sentences} câu, ${wrong.length} lỗi.`)
  if (wrong.length > 0) process.exitCode = 1
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
