import { useCallback, useEffect, useRef, useState } from 'react'
import type { CalendarEventDTO } from '../../../shared/backend'
import { parseIpcError } from '../../../shared/errors'
import type { EventQuery } from '../../../shared/ipc'
import { agendaQueries, queryAfter } from '../utils/agenda'
import { afterSave, type EventSave } from '../utils/eventSave'

const REFRESH_MS = 60_000
/** Coming back to the window right after a refresh asks for nothing new. */
const FOCUS_GAP_MS = 5_000

export interface AgendaFeed {
  /** null until the calendar answered for the first time. */
  events: CalendarEventDTO[] | null
  /** The last refresh failed; `events` may still hold what was known before. */
  failed: boolean
  /** Resolves to the events read, by a newer request when one took over, or to null when that failed. */
  refresh: () => Promise<CalendarEventDTO[] | null>
  /** Shows what a saved change did at once, before the next refresh. */
  applySave: (save: EventSave) => void
}

async function readUpcoming(now: Date): Promise<CalendarEventDTO[]> {
  const events: CalendarEventDTO[] = []
  let query: EventQuery | null = agendaQueries(now).upcoming
  while (query) {
    const answer = await window.api.listEvents(query)
    events.push(...answer)
    query = queryAfter(query, answer, now)
  }
  return events
}

/**
 * The events around now, for the side panel and the notifications. `calendar` names whose calendar it is (null: signed
 * out); they are read again every minute, also while the window is hidden, when it gets the focus, and on `refresh`.
 * Only the latest request counts: an answer for another calendar, or one that a newer request has overtaken, is
 * dropped.
 */
export function useAgenda(calendar: string | null): AgendaFeed {
  const [known, setKnown] = useState<{ calendar: string; events: CalendarEventDTO[] } | null>(null)
  const [failedFor, setFailedFor] = useState<string | null>(null)
  const latest = useRef(0)
  const newest = useRef<Promise<CalendarEventDTO[] | null> | null>(null)
  const askedAt = useRef(0)

  const read = useCallback(async (): Promise<CalendarEventDTO[] | null> => {
    const request = ++latest.current
    if (calendar === null) return null
    askedAt.current = Date.now()
    const now = new Date()
    try {
      const lists = await Promise.all([
        readUpcoming(now),
        window.api.listEvents(agendaQueries(now).recent)
      ])
      if (request !== latest.current) return newest.current
      const events = lists.flat()
      setKnown({ calendar, events })
      setFailedFor(null)
      return events
    } catch (err) {
      if (request !== latest.current) return newest.current
      console.warn('Failed to load the agenda:', parseIpcError(err).message)
      setFailedFor(calendar)
      return null
    }
  }, [calendar])

  const refresh = useCallback((): Promise<CalendarEventDTO[] | null> => {
    newest.current = read()
    return newest.current
  }, [read])

  useEffect(() => {
    async function start(): Promise<void> {
      await refresh()
    }
    void start()
    if (calendar === null) return undefined
    const timer = setInterval(() => void refresh(), REFRESH_MS)
    const onFocus = (): void => {
      if (Date.now() - askedAt.current > FOCUS_GAP_MS) void refresh()
    }
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [calendar, refresh])

  const applySave = useCallback((save: EventSave): void => {
    setKnown((prev) => {
      if (!prev) return prev
      // One that has no id for now cannot be opened from the panel: it comes back with the next answer.
      const events = prev.events.flatMap((event) => {
        const next = afterSave(event, save)
        return next?.id ? [next] : []
      })
      // The saved one may have been known only as part of its series.
      return { ...prev, events: [...events, save.after] }
    })
  }, [])

  return {
    events: calendar !== null && known?.calendar === calendar ? known.events : null,
    failed: calendar !== null && failedFor === calendar,
    refresh,
    applySave
  }
}
