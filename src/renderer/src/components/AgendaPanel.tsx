import { useMemo } from 'react'
import type { CalendarEventDTO } from '../../../shared/backend'
import type { AgendaFeed } from '../hooks/useAgenda'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useNow } from '../hooks/useNow'
import { useText } from '../hooks/useText'
import { agendaHours, agendaOf, agendaWhen, EMPTY_AGENDA, isHappening } from '../utils/agenda'
import { eventStyle } from '../utils/eventColors'
import { repeatText } from '../utils/repeatRules'
import { CalendarIcon, RepeatIcon } from './icons'
import './agenda.css'

/** From this width on the panel has its place in the right column (see the grid in main.css). */
const SIDE_COLUMN = '(min-width: 860px)'

interface AgendaPanelProps {
  feed: AgendaFeed
  onOpen: (event: CalendarEventDTO) => void
}

/** What is coming up and what has just been, at a glance; a click on an event opens its details. */
export function AgendaPanel({ feed, onOpen }: AgendaPanelProps): React.JSX.Element {
  const { agenda: t, event: eventText } = useText()
  const now = useNow()
  const inColumn = useMediaQuery(SIDE_COLUMN)
  const { events, failed, refresh } = feed
  const { upcoming, recent } = useMemo(
    () => (events ? agendaOf(events, now) : EMPTY_AGENDA),
    [events, now]
  )

  const row = (event: CalendarEventDTO, over: boolean): React.JSX.Element => {
    const title = event.summary || eventText.untitled
    const happening = !over && isHappening(event, now)
    const repeat = repeatText(event)
    return (
      <li key={event.id}>
        <button
          className={`agenda-row${over ? ' is-over' : ''}${happening ? ' is-now' : ''}`}
          style={eventStyle(event.color)}
          type="button"
          onClick={() => onOpen(event)}
          title={t.open(title)}
        >
          <span className="event-dot" aria-hidden="true" />
          <span className="agenda-text">
            <span className="agenda-title">{title}</span>
            <span className="agenda-when">
              {happening ? (
                // It is today: the badge takes the place of the day.
                <>
                  <span className="agenda-now">{eventText.now}</span> {agendaHours(event)}
                </>
              ) : (
                agendaWhen(event, now)
              )}
            </span>
          </span>
          {repeat && (
            <span className="agenda-repeat" title={repeat}>
              <RepeatIcon size={13} />
              <span className="sr-only">{repeat}</span>
            </span>
          )}
        </button>
      </li>
    )
  }

  const body = (
    <div className="agenda-body">
      {failed && (
        <p className="agenda-note" role="status">
          {t.failed}{' '}
          <button className="link-btn" type="button" onClick={() => void refresh()}>
            {t.retry}
          </button>
        </p>
      )}
      {events === null && !failed && <p className="agenda-note">{t.loading}</p>}
      {events !== null && (
        <section aria-label={t.upcoming}>
          <h3 className="agenda-heading">{t.upcoming}</h3>
          {upcoming.length ? (
            <ul className="agenda-list">{upcoming.map((event) => row(event, false))}</ul>
          ) : (
            <p className="agenda-note">{t.empty}</p>
          )}
        </section>
      )}
      {recent.length > 0 && (
        <section aria-label={t.recent}>
          <h3 className="agenda-heading">{t.recent}</h3>
          <ul className="agenda-list">{recent.map((event) => row(event, true))}</ul>
        </section>
      )}
    </div>
  )

  if (inColumn) {
    return (
      <section className="agenda-panel" aria-label={t.title}>
        <h2 className="panel-title">{t.title}</h2>
        {body}
      </section>
    )
  }
  return (
    <details className="agenda-panel">
      <summary>
        <CalendarIcon />
        <span className="panel-title">{t.title}</span>
        {events !== null && <span className="agenda-count">{t.count(upcoming.length)}</span>}
      </summary>
      {body}
    </details>
  )
}
