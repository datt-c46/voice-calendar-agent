import { useMemo } from 'react'
import type { CalendarEventDTO } from '../../../shared/backend'
import type { AgendaFeed } from '../hooks/useAgenda'
import { useFold } from '../hooks/useFold'
import { useNow } from '../hooks/useNow'
import { useText } from '../hooks/useText'
import { agendaHours, agendaView, agendaWhen, EMPTY_VIEW, isHappening } from '../utils/agenda'
import { eventStyle } from '../utils/eventColors'
import { repeatText } from '../utils/repeatRules'
import { CalendarIcon, RepeatIcon } from './icons'
import { PanelTitle } from './PanelTitle'
import './agenda.css'

interface AgendaPanelProps {
  feed: AgendaFeed
  onOpen: (event: CalendarEventDTO) => void
}

/**
 * What is coming up, by this week, this month and later, and what has just been, at a glance; a click on an event opens
 * its details.
 */
export function AgendaPanel({ feed, onOpen }: AgendaPanelProps): React.JSX.Element {
  const { agenda: t, event: eventText } = useText()
  const now = useNow()
  const fold = useFold('agenda')
  const { events, failed, refresh } = feed
  const { groups, recent } = useMemo(
    () => (events ? agendaView(events, now) : EMPTY_VIEW),
    [events, now]
  )
  const upcoming = groups.reduce((sum, group) => sum + group.events.length, 0)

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
      {events !== null && upcoming === 0 && <p className="agenda-note">{t.empty}</p>}
      {groups.map((group) => (
        <section key={group.id} data-group={group.id} aria-label={t.groups[group.id]}>
          <h3 className="agenda-heading">{t.groups[group.id]}</h3>
          <ul className="agenda-list">{group.events.map((event) => row(event, false))}</ul>
        </section>
      ))}
      {recent.length > 0 && (
        <section data-group="recent" aria-label={t.recent}>
          <h3 className="agenda-heading">{t.recent}</h3>
          <ul className="agenda-list">{recent.map((event) => row(event, true))}</ul>
        </section>
      )}
    </div>
  )

  const count = events !== null && <span className="agenda-count">{t.count(upcoming)}</span>

  if (fold.inColumn) {
    return (
      <section className={`agenda-panel${fold.folded ? ' is-folded' : ''}`} aria-label={t.title}>
        <PanelTitle title={t.title} fold={fold}>
          {count}
        </PanelTitle>
        {!fold.folded && body}
      </section>
    )
  }
  return (
    <details className="agenda-panel">
      <summary>
        <CalendarIcon />
        <span className="panel-title">{t.title}</span>
        {count}
      </summary>
      {body}
    </details>
  )
}
