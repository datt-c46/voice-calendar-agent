/**
 * Sends the sentences of the guides of Help (src/renderer/src/tour/guides.ts) as the user would, in each language and in
 * the order of their guides, to a voice-backend of its own that reads with its rules only: what a user without a model
 * gets. Each guide starts on an empty calendar, in a new conversation. It fails when the assistant did not understand a
 * sentence or an answer (UNKNOWN, CHAT), could not do it, or asked nothing where a guide has the user answer a question.
 * Questions are answered as in the guides: Confirm clicked (typed), or a yes said (--voice), and a choice clicked.
 *
 *   pnpm help:check              vi, en and zh, typed
 *   pnpm help:check en           one language
 *   pnpm help:check --voice      said aloud: a new event, too, waits for a yes then
 *
 * Needs the build of voice-backend and the test PostgreSQL of test/e2e (backendHarness.ts).
 */
import type { Lang } from '../../src/shared/backend'
import type { Messages } from '../../src/shared/i18n'
import { en } from '../../src/shared/i18n/en'
import { vi } from '../../src/shared/i18n/vi'
import { zh } from '../../src/shared/i18n/zh'
import { GUIDES, HELP_SECTIONS } from '../../src/renderer/src/tour/guides'
import type { TourFacts } from '../../src/renderer/src/tour/steps'
import { startE2EBackend } from '../e2e/backendHarness'
import { DEMO_TIME_ZONE } from './days'

const MESSAGES: Record<Lang, Messages> = { vi, en, zh }
const YES: Record<Lang, string> = { vi: 'có', en: 'yes', zh: '好的' }
/** Not understood as a command about the calendar. */
const NOT_UNDERSTOOD = new Set(['UNKNOWN', 'CHAT'])

type Reply = {
  message: string
  intent: string
  success: boolean
  conversationId: string
  requiresConfirmation?: boolean
  pendingAction?: { id: string }
  choices?: { id: string; label: string }[]
}
type CalendarEvent = {
  id: string
  seriesId?: string
  summary: string
  start: { dateTime: string }
  location?: string
  description?: string
  color?: string
  reminders?: number[]
}

/** What the guidance of a step is given: an empty input bar, nothing awaited. */
const FACTS: TourFacts = {
  signingIn: false,
  draft: '',
  processing: false,
  answers: 0,
  sent: 0,
  voice: 'idle',
  voiceError: null,
  wakePhrase: '',
  wakeEnabled: false,
  model: null,
  settingsOpen: false,
  conversationsOpen: false,
  editorOpen: false,
  awaitingReply: true,
  choosing: false,
  failed: false,
  asking: false
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  const source = args.includes('--voice') ? 'voice' : 'text'
  const wanted = args.filter((arg) => !arg.startsWith('--'))
  const languages = (['vi', 'en', 'zh'] as const).filter(
    (lang) => wanted.length === 0 || wanted.includes(lang)
  )
  const backend = await startE2EBackend()
  const problems: string[] = []
  let sentences = 0
  try {
    for (const lang of languages) {
      const { accessToken } = await backend.devLogin(`help-check-${lang}@example.com`)
      const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
        const response = await fetch(`${backend.apiUrl}${path}`, {
          method,
          headers: {
            authorization: `Bearer ${accessToken}`,
            ...(body === undefined ? {} : { 'content-type': 'application/json' })
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) })
        })
        const text = await response.text()
        if (!response.ok)
          throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 300)}`)
        return (text ? JSON.parse(text) : null) as T
      }
      const events = async (): Promise<CalendarEvent[]> => {
        const query = new URLSearchParams({
          timeMin: new Date(Date.now() - 86_400_000).toISOString(),
          timeMax: new Date(Date.now() + 60 * 86_400_000).toISOString(),
          timeZone: DEMO_TIME_ZONE,
          maxResults: '250'
        })
        return (await call<{ items: CalendarEvent[] }>('GET', `/calendar/events?${query}`)).items
      }
      await call('PATCH', '/me/settings', { language: lang })
      const t = MESSAGES[lang]
      console.log(`\n=== ${lang} (${source}) ===`)

      for (const id of HELP_SECTIONS.flatMap(({ guides }) => guides)) {
        const steps = GUIDES[id].steps.filter(({ practice }) => practice)
        if (steps.length === 0) continue
        // A repeating event once, by its series.
        const ids = new Set((await events()).map((event) => event.seriesId ?? event.id))
        for (const id of ids) await call('DELETE', `/calendar/events/${encodeURIComponent(id)}`)
        console.log(`\n${t.help.guides[id].name}`)
        let last: Reply | undefined
        const send = async (text: string, choice?: string): Promise<Reply> => {
          sentences++
          last = await call<Reply>('POST', '/agent/command', {
            text,
            timeZone: DEMO_TIME_ZONE,
            source,
            ...(choice ? { choice } : {}),
            ...(last ? { conversationId: last.conversationId } : {})
          })
          return last
        }
        /** The Confirm button of the answer. */
        const confirm = async (actionId: string): Promise<Reply> => {
          const reply = await call<Reply>(
            'POST',
            `/agent/actions/${encodeURIComponent(actionId)}/confirm`
          )
          last = { ...reply, conversationId: reply.conversationId ?? last?.conversationId }
          return last
        }
        /** What the assistant asks now: a choice to click, or a yes to what it will do. */
        const asks = (reply: Reply | undefined): boolean =>
          (reply?.choices?.length ?? 0) > 0 || reply?.requiresConfirmation === true
        const show = (id: string, said: string, reply: Reply): void =>
          console.log(
            `  ${id}: ${said}\n    → ${reply.intent}: ${reply.message.replace(/\s+/g, ' ').slice(0, 220)}`
          )
        /** Understood and done, or a question about it: what the guide takes as done (TourFacts.failed). */
        const check = (id: string, said: string, reply: Reply): void => {
          show(id, said, reply)
          if (NOT_UNDERSTOOD.has(reply.intent) || reply.intent === 'ERROR')
            problems.push(
              `${lang} ${id}: "${said}" was not understood (${reply.intent}): ${reply.message}`
            )
          else if (!reply.success && !asks(reply))
            problems.push(`${lang} ${id}: "${said}" was not done: ${reply.message}`)
        }
        for (const step of steps) {
          if (step.practice === 'say') {
            const said = step.guidance(t, FACTS, FACTS).example ?? ''
            check(step.id, said, await send(said))
            continue
          }
          if (!asks(last)) {
            // A new event waits for a yes only when it was said aloud; a change of those just made, not at all.
            if (
              (step.asks === 'confirmSpoken' && source === 'text') ||
              step.asks === 'confirmMaybe'
            )
              console.log(`  - ${step.id}: nothing asked, as may be`)
            else problems.push(`${lang} ${step.id}: nothing asked, but the guide has it answered`)
            continue
          }
          if (step.asks === 'choose' && !last?.choices?.length)
            problems.push(`${lang} ${step.id}: a yes was asked, but the guide has a choice made`)
          // As the guide does: answered until nothing more is asked (which event, then whether to do it).
          for (let round = 0; asks(last); round++) {
            if (round === 3) {
              problems.push(
                `${lang} ${step.id}: still asking after three answers: ${last?.message}`
              )
              break
            }
            const [choice] = last?.choices ?? []
            const action = last?.pendingAction?.id
            if (choice) check(step.id, `[${choice.label}]`, await send(choice.label, choice.id))
            else if (source === 'text' && action) check(step.id, '[Confirm]', await confirm(action))
            else check(step.id, YES[lang], await send(YES[lang]))
          }
        }
        for (const event of await events()) {
          const details = [
            event.location,
            event.reminders?.length ? `-${event.reminders.join(',')}′` : '',
            event.color,
            event.description?.replace(/\n/g, ' / ')
          ].filter(Boolean)
          console.log(`    ▣ ${event.start.dateTime} ${event.summary} ${details.join(' | ')}`)
        }
      }
    }
  } finally {
    await backend.stop()
  }
  console.log(`\n${sentences} câu, ${problems.length} lỗi.`)
  if (sentences === 0) problems.push(`no language in ${args.join(' ')}`)
  for (const problem of problems) console.log(`! ${problem}`)
  if (problems.length > 0) process.exitCode = 1
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
