import { useId } from 'react'
import { useText } from '../../hooks/useText'
import {
  canAddReminder,
  NEW_REMINDER,
  rowMinutes,
  withReminderMode,
  type EventForm,
  type ReminderMode,
  type ReminderRow,
  type ReminderWay
} from '../../utils/eventDetails'
import { REMINDER_UNIT_MINUTES } from '../../utils/reminders'
import { PlusIcon, TrashIcon } from '../icons'
import { Problem, Select } from './controls'

const MODES: readonly ReminderMode[] = ['default', 'custom', 'none']
const WAYS: readonly ReminderWay[] = ['popup', 'email']
/** Smallest unit first, as people read them. */
const UNITS = [...REMINDER_UNIT_MINUTES].reverse().map(([unit]) => unit)

interface RemindersFieldProps {
  form: EventForm
  /** The calendar can send e-mails too. */
  sendsEmails: boolean
  hasProblem: boolean
  onChange: (patch: Partial<EventForm>) => void
}

/** When to notify the user before an event, each time in this app or by e-mail. */
export function RemindersField(props: RemindersFieldProps): React.JSX.Element {
  const { form, sendsEmails, hasProblem, onChange } = props
  const { editor: t, event: eventText } = useText()
  const id = useId()
  const { reminders } = form

  const changeRow = (index: number, patch: Partial<ReminderRow>): void =>
    onChange({ reminders: reminders.map((row, i) => (i === index ? { ...row, ...patch } : row)) })
  const removeRow = (index: number): void => {
    const left = reminders.filter((_, i) => i !== index)
    onChange({ reminders: left, reminderMode: left.length ? 'custom' : 'none' })
  }

  return (
    <div className="editor-field">
      <label htmlFor={`${id}-mode`}>{t.reminders}</label>
      <Select
        id={`${id}-mode`}
        value={form.reminderMode}
        options={MODES.map((mode) => [mode, t.reminderModes[mode]] as const)}
        onChange={(mode) => onChange(withReminderMode(form, mode))}
      />
      {form.reminderMode === 'custom' && (
        <>
          <ul className="editor-reminders">
            {reminders.map((row, i) => (
              // Rows have no identity of their own: they are typed, not stored.
              <li key={i} className="editor-reminder">
                {sendsEmails && (
                  <Select
                    className="editor-way"
                    label={t.reminderWay(i + 1)}
                    value={row.way}
                    options={WAYS.map((way) => [way, t.reminderWays[way]] as const)}
                    onChange={(way) => changeRow(i, { way })}
                  />
                )}
                <input
                  className="editor-control editor-number"
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  value={row.amount}
                  aria-label={t.reminderAmount(i + 1)}
                  aria-invalid={hasProblem && rowMinutes(row) === null}
                  aria-describedby={hasProblem ? `${id}-error` : undefined}
                  onChange={(e) => changeRow(i, { amount: e.target.value })}
                />
                <Select
                  className="editor-unit"
                  label={t.reminderUnit(i + 1)}
                  value={row.unit}
                  options={UNITS.map((unit) => [unit, eventText.units[unit]] as const)}
                  onChange={(unit) => changeRow(i, { unit })}
                />
                <span className="editor-before">{t.beforeStart}</span>
                <button
                  className="editor-icon-btn"
                  type="button"
                  onClick={() => removeRow(i)}
                  aria-label={t.removeReminder(i + 1)}
                  title={t.removeReminder(i + 1)}
                >
                  <TrashIcon />
                </button>
              </li>
            ))}
          </ul>
          {hasProblem && <Problem id={`${id}-error`}>{t.reminderRange}</Problem>}
          {canAddReminder(form) && (
            <button
              className="link-btn editor-add"
              type="button"
              onClick={() => onChange({ reminders: [...reminders, NEW_REMINDER] })}
            >
              <PlusIcon /> {t.addReminder}
            </button>
          )}
        </>
      )}
    </div>
  )
}
