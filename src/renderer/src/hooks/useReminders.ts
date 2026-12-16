import { useEffect, useRef } from 'react'
import type { CalendarEventDTO } from '../../../shared/backend'
import { dueReminders, reminderNotice } from '../utils/dueReminders'

const MINUTE_MS = 60_000

/** A notification of the desktop; a click on it brings the app to the front. */
function notify(event: CalendarEventDTO, minutes: number): void {
  const { title, body } = reminderNotice(event, minutes)
  const notice = new Notification(title, { body, silent: false })
  notice.onclick = () => void window.api.showWindow()
}

/**
 * Shows the notifications of `events` (null: nobody is signed in) when they are due, each once, for as long as the
 * app runs. It looks whenever the events were read again and at the turn of every minute, as events start on one.
 */
export function useReminders(events: readonly CalendarEventDTO[] | null): void {
  const raised = useRef(new Set<string>())

  useEffect(() => {
    if (events === null) return undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const look = (): void => {
      const now = Date.now()
      for (const { key, event, minutes } of dueReminders(events, now, raised.current)) {
        raised.current.add(key)
        notify(event, minutes)
      }
      timer = setTimeout(look, MINUTE_MS - (now % MINUTE_MS))
    }
    look()
    return () => clearTimeout(timer)
  }, [events])
}
