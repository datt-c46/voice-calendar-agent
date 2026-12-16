import React, { type ReactNode } from 'react'
import type { CalendarEventDTO, EventGuest } from '../../../shared/backend'
import { useNow } from '../hooks/useNow'
import { useText } from '../hooks/useText'
import { isOver } from '../utils/agenda'
import { eventColorName, eventStyle } from '../utils/eventColors'
import { eventWhen } from '../utils/eventFormat'
import { guestName } from '../utils/guests'
import { isGoogleMeet, webUrl } from '../utils/links'
import { emailsText, remindersText } from '../utils/reminders'
import { repeatText } from '../utils/repeatRules'
import { GlobeIcon, LockIcon, MailIcon, PeopleIcon, VideoIcon } from './eventIcons'
import { GuestName } from './GuestName'
import {
  BellIcon,
  ClockIcon,
  FreeIcon,
  LinkOutIcon,
  NoteIcon,
  PencilIcon,
  PinIcon,
  QuestionIcon,
  RepeatIcon
} from './icons'
import './event-card.css'

export type CalendarEventProps = CalendarEventDTO

/** The card names so many guests, and counts the others. */
const GUESTS_NAMED = 3

interface EventCardProps {
  event: CalendarEventProps
  /** Opens the editor of the event's details; without it the card only shows them. */
  onEdit?: (event: CalendarEventProps) => void
}

interface ChipProps {
  icon: ReactNode
  /** What it is about, for who cannot see the icon. */
  about?: string
  kind?: string
  children: string
}

function Chip({ icon, about, kind, children }: ChipProps): React.JSX.Element {
  return (
    <li className={`event-chip${kind ? ` ${kind}` : ''}`}>
      {icon}
      {about && <span className="sr-only">{about}: </span>}
      <span className="event-chip-text" title={children}>
        {children}
      </span>
    </li>
  )
}

function Guests({ guests }: { guests: readonly EventGuest[] }): React.JSX.Element {
  const { event: t } = useText()
  const others = guests.slice(GUESTS_NAMED)
  return (
    <div className="event-card-guests">
      <PeopleIcon />
      <span className="sr-only">{t.guests}:</span>
      <ul>
        {guests.slice(0, GUESTS_NAMED).map((guest) => (
          <li key={guest.email}>
            <GuestName guest={guest} />
          </li>
        ))}
        {others.length > 0 && (
          <li title={others.map(guestName).join(', ')}>
            <span aria-hidden="true">+{others.length}</span>
            <span className="sr-only">{t.moreGuests(others.length)}</span>
          </li>
        )}
      </ul>
    </div>
  )
}

/**
 * One event: its title and time first, then what else is known of it as small labels (place, notifications, repeat,
 * tag, free, who sees it, the own answer), who is invited and the way into its video call, in the colour of its tag.
 * An event that is over is drawn fainter.
 */
export const EventCard: React.FC<EventCardProps> = ({ event, onEdit }) => {
  const { event: t } = useText()
  const now = useNow()
  const title = event.summary || t.untitled
  const when = eventWhen(event)
  const over = isOver(event, now)
  const tag = eventColorName(event.color)
  const repeat = repeatText(event)
  const { visibility, myResponse } = event
  // Only events of Google Calendar have these.
  const link = webUrl(event.htmlLink)
  const call = webUrl(event.meetUrl)

  const chips = [
    event.location && (
      <Chip key="place" icon={<PinIcon />} about={t.location} kind="is-place">
        {event.location}
      </Chip>
    ),
    event.reminders && (
      <Chip key="reminders" icon={<BellIcon />} about={t.reminder}>
        {remindersText(event.reminders)}
      </Chip>
    ),
    event.emailReminders?.length && (
      <Chip key="emails" icon={<MailIcon />} about={t.reminder}>
        {emailsText(event.emailReminders)}
      </Chip>
    ),
    repeat && (
      <Chip key="repeat" icon={<RepeatIcon />} about={t.repeat} kind="is-long">
        {repeat}
      </Chip>
    ),
    tag && (
      <Chip
        key="tag"
        icon={<span className="event-dot" aria-hidden="true" />}
        about={t.tag}
        kind="is-tag"
      >
        {tag}
      </Chip>
    ),
    event.showAs === 'free' && (
      <Chip key="free" icon={<FreeIcon />}>
        {t.free}
      </Chip>
    ),
    visibility && (
      <Chip key="visibility" icon={visibility === 'private' ? <LockIcon /> : <GlobeIcon />}>
        {t.visibilities[visibility]}
      </Chip>
    ),
    myResponse && (
      <Chip key="answer" icon={<QuestionIcon />} kind={`is-answer-${myResponse}`}>
        {t.myAnswers[myResponse]}
      </Chip>
    )
  ].filter(Boolean)

  return (
    <div
      className={`event-card${over ? ' is-over' : ''}`}
      style={eventStyle(event.color)}
      data-color={tag ? event.color : undefined}
    >
      <div className="event-card-head">
        <div className="event-card-title">{title}</div>
        {onEdit && (
          <button
            className="event-card-edit"
            type="button"
            onClick={() => onEdit(event)}
            aria-label={t.editNamed(title)}
            title={t.edit}
          >
            <PencilIcon />
          </button>
        )}
      </div>
      <div className="event-card-time">
        <ClockIcon />
        <strong>{when.time}</strong>
        {when.day && <span>{when.day}</span>}
        {over && <span className="event-card-over">{t.over}</span>}
      </div>
      {chips.length > 0 && <ul className="event-chips">{chips}</ul>}
      {!!event.guests?.length && <Guests guests={event.guests} />}
      {event.description && (
        <p className="event-card-desc">
          <NoteIcon />
          <span className="sr-only">{t.notes}: </span>
          <span className="event-card-desc-text">{event.description}</span>
        </p>
      )}
      {(call || link) && (
        <div className="event-card-links">
          {call && (
            <a className="event-card-call" href={call} target="_blank" rel="noreferrer noopener">
              <VideoIcon /> {isGoogleMeet(call) ? t.joinMeet : t.joinCall}
            </a>
          )}
          {link && (
            <a className="event-card-link" href={link} target="_blank" rel="noreferrer noopener">
              {t.openInGoogle} <LinkOutIcon size={13} />
            </a>
          )}
        </div>
      )}
    </div>
  )
}
