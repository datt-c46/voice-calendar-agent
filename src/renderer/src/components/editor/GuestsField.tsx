import { useId, useRef } from 'react'
import { flushSync } from 'react-dom'
import { MAX_GUESTS_AT_ONCE, type CalendarEventDTO } from '../../../../shared/backend'
import { useText } from '../../hooks/useText'
import { hasGuests, type EventForm, type FormProblem } from '../../utils/eventDetails'
import { guestName, readAddresses, withGuests, withoutGuests } from '../../utils/guests'
import { GuestName } from '../GuestName'
import { CrossIcon } from '../icons'
import { Problem } from './controls'

interface GuestsFieldProps {
  event: CalendarEventDTO
  form: EventForm
  problem: 'guest' | 'guests' | null
  /** With what is wrong with the text that could not be taken as an address. */
  onChange: (patch: Partial<EventForm>, problem?: FormProblem | null) => void
}

/** Who is invited: an address is added with Enter or a comma, or with the form itself. */
export function GuestsField(props: GuestsFieldProps): React.JSX.Element {
  const { event, form, problem, onChange } = props
  const { editor, event: eventText } = useText()
  const t = editor.guests
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const { guests, guestText } = form

  const add = (typed: string): void => {
    const { addresses, rest } = readAddresses(typed)
    flushSync(() =>
      onChange(
        { guests: withGuests(guests, addresses, event.guests), guestText: rest },
        rest ? 'guest' : null
      )
    )
    // A long list scrolls, and the new ones are at its end.
    if (addresses.length) listRef.current?.lastElementChild?.scrollIntoView({ block: 'nearest' })
  }
  const remove = (email: string): void => {
    onChange({ guests: withoutGuests(guests, [email]) })
    inputRef.current?.focus()
  }

  return (
    <div className="editor-field">
      <label htmlFor={`${id}-guest`}>{t.label}</label>
      {guests.length > 0 && (
        <ul ref={listRef} className="editor-guests">
          {guests.map((guest) => {
            const name = guestName(guest)
            return (
              <li key={guest.email}>
                <span className="editor-guest">
                  <GuestName guest={guest} />
                  {name !== guest.email && <small>{guest.email}</small>}
                </span>
                {guest.organizer ? (
                  <small>{t.organizer}</small>
                ) : (
                  <>
                    <small aria-hidden="true">{eventText.answers[guest.response]}</small>
                    <button
                      className="editor-icon-btn"
                      type="button"
                      onClick={() => remove(guest.email)}
                      aria-label={t.remove(name)}
                      title={t.remove(name)}
                    >
                      <CrossIcon />
                    </button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="sr-only" role="status">
        {guests.length > 0 && t.count(guests.length)}
      </p>
      <input
        ref={inputRef}
        id={`${id}-guest`}
        className="editor-control"
        inputMode="email"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={guestText}
        placeholder={t.hint}
        aria-invalid={problem !== null}
        aria-describedby={problem ? `${id}-error` : undefined}
        onChange={(e) => {
          const typed = e.target.value
          if (/[,;]\s*$/.test(typed)) add(typed)
          else onChange({ guestText: typed })
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || !guestText.trim() || e.nativeEvent.isComposing) return
          e.preventDefault()
          add(guestText)
        }}
        onPaste={(e) => {
          const pasted = e.clipboardData.getData('text')
          if (!/[\s,;]/.test(pasted.trim())) return
          e.preventDefault()
          add(`${guestText} ${pasted}`)
        }}
      />
      {problem && (
        <Problem id={`${id}-error`}>
          {problem === 'guest' ? t.invalid : t.tooMany(MAX_GUESTS_AT_ONCE)}
        </Problem>
      )}
      {hasGuests(event, form) && (
        <label className="editor-check">
          <input
            type="checkbox"
            checked={form.notifyGuests}
            onChange={(e) => onChange({ notifyGuests: e.target.checked }, problem)}
          />
          {t.notify}
        </label>
      )}
    </div>
  )
}
