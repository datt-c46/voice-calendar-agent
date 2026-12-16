import { useRef, useState } from 'react'
import type { Lang } from '../../../shared/backend'
import { parseIpcError } from '../../../shared/errors'
import { useLang } from './useText'

/** What to tell the user after an action; null: nothing. */
export type Outcome = { ok: boolean; text: string } | null

/**
 * Runs one action at a time and keeps its outcome until the language of the app changes. One that throws ends with the
 * reason.
 */
export function useAction(): {
  busy: boolean
  outcome: Outcome
  run: (action: () => Promise<Outcome>) => Promise<Outcome>
  clear: () => void
} {
  const language = useLang()
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState<{ outcome: Outcome; language: Lang } | null>(null)
  const running = useRef(false)
  if (last !== null && last.language !== language) setLast(null)

  async function run(action: () => Promise<Outcome>): Promise<Outcome> {
    if (running.current) return null
    running.current = true
    setBusy(true)
    setLast(null)
    let result: Outcome
    try {
      result = await action()
    } catch (err) {
      result = { ok: false, text: parseIpcError(err).message }
    }
    running.current = false
    setBusy(false)
    setLast({ outcome: result, language })
    return result
  }

  return { busy, outcome: last?.outcome ?? null, run, clear: () => setLast(null) }
}
