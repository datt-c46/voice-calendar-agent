import { useId, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import {
  EVENT_COLORS,
  EVENT_VISIBILITIES,
  INVITATION_ANSWERS,
  SERIES_SCOPES,
  type CalendarEventDTO,
  type UpdateEventInput
} from '../../../shared/backend'
import { useAction } from '../hooks/useAction'
import { useText } from '../hooks/useText'
import { isSeries } from '../utils/agenda'
import { eventStyle } from '../utils/eventColors'
import {
  eventForm,
  eventPatch,
  formProblem,
  scopeChoice,
  type EventForm,
  type FormProblem
} from '../utils/eventDetails'
import { Problem, Segments, Select } from './editor/controls'
import { GuestsField } from './editor/GuestsField'
import { MeetField } from './editor/MeetField'
import { RemindersField } from './editor/RemindersField'
import { RepeatField } from './editor/RepeatField'
import { TimeFields } from './editor/TimeFields'
import { WorkspaceDialog } from './WorkspaceDialog'
import './event-editor.css'

const TAGS = ['default', ...EVENT_COLORS] as const
const SHOW_AS = ['busy', 'free'] as const
const VISIBILITIES = ['default', ...EVENT_VISIBILITIES] as const
/** Lengths the server accepts. */
const MAX = { summary: 500, location: 500, description: 8000 } as const

interface EventEditorProps {
  event: CalendarEventDTO
  /** Saves the changed fields; what it throws is shown in the dialog, which then stays open. */
  onSave: (patch: UpdateEventInput) => Promise<void>
  onClose: () => void
}

/**
 * The details of one event, in the order of the calendar's own form: only what was changed is sent. What only Google
 * Calendar has (video call, guests, e-mails, who sees it) is not there for an event of the app's own calendar.
 */
export function EventEditor({ event, onSave, onClose }: EventEditorProps): React.JSX.Element {
  const { editor: t, event: eventText } = useText()
  const id = useId()
  const [form, setForm] = useState<EventForm>(() => eventForm(event))
  const [problem, setProblem] = useState<FormProblem | null>(null)
  const { busy, outcome, run } = useAction()
  const choice = scopeChoice(event, form)
  const isWhole = isSeries(event)
  const isGoogle = event.provider === 'google'
  const scopeHint = `${id}-scope-hint`
  const tagName = (tag: EventForm['color']): string =>
    tag === 'default' ? t.tagDefault : eventText.colors[tag]

  const change = (patch: Partial<EventForm>, found: FormProblem | null = null): void => {
    setForm((prev) => ({ ...prev, ...patch }))
    setProblem(found)
  }
  /** The problem when it is one of these, for the field that has them. */
  const oneOf = <T extends FormProblem>(...kinds: T[]): T | null =>
    kinds.find((kind) => kind === problem) ?? null

  const submit = (submitted: FormEvent<HTMLFormElement>): void => {
    submitted.preventDefault()
    if (busy) return
    const found = formProblem(event, form)
    // At once: the field that is wrong is then looked up in the page.
    flushSync(() => setProblem(found))
    if (found) {
      const wrong = submitted.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]')
      // It may have been folded away, before or after it was said to be wrong.
      const fold = wrong?.closest('details')
      if (fold) fold.open = true
      wrong?.focus()
      return
    }
    const patch = eventPatch(event, form)
    if (Object.keys(patch).length === 0) return onClose()
    void run(async () => {
      await onSave(patch)
      return null
    })
  }

  return (
    <WorkspaceDialog title={t.title} onClose={onClose}>
      <form className="event-editor" onSubmit={submit} noValidate>
        <div className="editor-field">
          <label htmlFor={`${id}-name`}>{t.name}</label>
          <input
            id={`${id}-name`}
            className="editor-control editor-name"
            value={form.summary}
            maxLength={MAX.summary}
            aria-invalid={problem === 'name'}
            aria-describedby={problem === 'name' ? `${id}-name-error` : undefined}
            onChange={(e) => change({ summary: e.target.value })}
          />
          {problem === 'name' && <Problem id={`${id}-name-error`}>{t.nameRequired}</Problem>}
        </div>

        <TimeFields
          times={form.times}
          timeZone={event.start.timeZone}
          problem={oneOf('time', 'order', 'day')}
          onChange={(times) => change({ times })}
        />

        <RepeatField
          event={event}
          form={form}
          problem={oneOf('interval', 'until', 'count')}
          describedBy={isWhole ? scopeHint : undefined}
          onChange={change}
        />

        {choice && (
          <Segments
            name={`${id}-scope`}
            legend={t.scopes.label}
            value={choice.scope}
            options={SERIES_SCOPES.map((scope) => [scope, t.scopes[scope]] as const)}
            possible={choice.possible}
            describedBy={choice.possible.includes('occurrence') ? undefined : scopeHint}
            onChange={(scope) => change({ scope })}
          >
            {/* Always there: a screen reader then says the hint when the other field takes a choice away. */}
            <div role="status">
              {!choice.possible.includes('occurrence') && (
                <p id={scopeHint} className="editor-hint">
                  {t.scopes.fixed}
                </p>
              )}
            </div>
          </Segments>
        )}
        {isWhole && (
          <p id={scopeHint} className="editor-hint">
            {t.scopes.whole}
          </p>
        )}

        <div className="editor-field">
          <label htmlFor={`${id}-place`}>{t.place}</label>
          <input
            id={`${id}-place`}
            className="editor-control"
            value={form.location}
            maxLength={MAX.location}
            placeholder={t.placeHint}
            onChange={(e) => change({ location: e.target.value })}
          />
        </div>

        {isGoogle && (
          <>
            <MeetField
              url={event.meetUrl}
              wanted={form.meet}
              onChange={(meet) => change({ meet })}
            />
            <GuestsField
              event={event}
              form={form}
              problem={oneOf('guest', 'guests')}
              onChange={change}
            />
          </>
        )}

        {event.myResponse && (
          <Segments
            name={`${id}-answer`}
            legend={t.answer}
            value={form.answer}
            options={INVITATION_ANSWERS.map((answer) => [answer, t.answers[answer]] as const)}
            onChange={(answer) => change({ answer })}
          />
        )}

        <RemindersField
          form={form}
          sendsEmails={isGoogle}
          hasProblem={problem === 'reminder'}
          onChange={change}
        />

        <div className="editor-pair">
          <div className="editor-field">
            <label htmlFor={`${id}-show`}>{t.showAs}</label>
            <Select
              id={`${id}-show`}
              value={form.showAs}
              options={SHOW_AS.map((showAs) => [showAs, eventText[showAs]] as const)}
              onChange={(showAs) => change({ showAs })}
            />
          </div>
          {isGoogle && (
            <div className="editor-field">
              <label htmlFor={`${id}-visibility`}>{t.visibility}</label>
              <Select
                id={`${id}-visibility`}
                value={form.visibility}
                options={VISIBILITIES.map(
                  (who) =>
                    [
                      who,
                      who === 'default' ? t.visibilityDefault : eventText.visibilities[who]
                    ] as const
                )}
                onChange={(visibility) => change({ visibility })}
              />
            </div>
          )}
        </div>

        <fieldset className="editor-field editor-tags">
          <legend>
            {t.tag} <span className="editor-tag-name">{tagName(form.color)}</span>
          </legend>
          <div className="editor-swatches">
            {TAGS.map((tag) => (
              <label
                key={tag}
                className="editor-swatch"
                style={eventStyle(tag)}
                title={tagName(tag)}
              >
                <input
                  type="radio"
                  name={`${id}-tag`}
                  value={tag}
                  checked={form.color === tag}
                  onChange={() => change({ color: tag })}
                />
                <span className="sr-only">{tagName(tag)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="editor-field">
          <label htmlFor={`${id}-description`}>{t.description}</label>
          <textarea
            id={`${id}-description`}
            className="editor-control"
            rows={3}
            value={form.description}
            maxLength={MAX.description}
            placeholder={t.descriptionHint}
            onChange={(e) => change({ description: e.target.value })}
          />
        </div>

        <div className="editor-footer">
          {outcome && !outcome.ok && (
            <p className="notice notice-error" role="alert">
              {t.failed(outcome.text)}
            </p>
          )}
          <div className="editor-actions">
            <button className="btn" type="button" onClick={onClose}>
              {t.cancel}
            </button>
            <button className="btn btn-primary" type="submit" aria-disabled={busy}>
              {busy ? t.saving : t.save}
            </button>
          </div>
        </div>
      </form>
    </WorkspaceDialog>
  )
}
