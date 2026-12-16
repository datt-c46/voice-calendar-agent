import React, { useId, useState } from 'react'
import type { AgentChoiceDTO } from '../../../shared/backend'
import { useText } from '../hooks/useText'
import { asksTime, asksValue, pickedTimeText, pickerMin } from '../utils/choices'
import { eventStyle } from '../utils/eventColors'
import './choice-values.css'

interface ChoiceListProps {
  choices: AgentChoiceDTO[]
  /** Several events can be ticked, then sent together (delete questions). */
  multiple: boolean
  /** The picked events will be deleted (otherwise: chosen). */
  removes: boolean
  disabled: boolean
  onChoose: (picked: AgentChoiceDTO[]) => void
  /** A "when?" question: another date and time, picked instead of an offered start ("17/12/2026 15:30"). */
  onOtherTime?: (text: string) => void
}

/**
 * Answer buttons of the agent's "which event?" question. Single mode: a click answers. Multiple mode: rows toggle,
 * then "Xóa N lịch đã chọn" sends them together; "Chọn tất cả" ticks every row. For "when should the event start?"
 * the rows are the free starts offered, and a date and time picker takes any other time. The values of an "into
 * what?" question (a colour, "Trước 10 phút", "Hàng tuần") are short: buttons side by side, a colour with its swatch.
 */
export const ChoiceList: React.FC<ChoiceListProps> = ({
  choices,
  multiple,
  removes,
  disabled,
  onChoose,
  onOtherTime
}) => {
  const { choices: t } = useText()
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  const [otherTime, setOtherTime] = useState('')
  const pickerId = useId()
  const time = asksTime(choices)
  const value = asksValue(choices)
  const events = choices.filter((c) => c.kind === 'event' || c.kind === 'time')
  const other = pickedTimeText(otherTime)
  const cancel = choices.find((c) => c.kind === 'cancel')
  const picked = events.filter((c) => selected.has(c.id))
  const allPicked = events.length > 0 && picked.length === events.length

  const toggle = (id: string): void =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <div
      className="choice-list"
      role="group"
      aria-label={value ? t.pickValue : time ? t.pickTime : multiple ? t.pickSeveral : t.pickOne}
    >
      {value && (
        <div className="choice-values">
          {choices
            .filter((choice) => choice.kind === 'value')
            .map((choice) => (
              <button
                key={choice.id}
                className="choice-value"
                style={eventStyle(choice.color)}
                disabled={disabled}
                onClick={() => onChoose([choice])}
                type="button"
              >
                {choice.color && <span className="choice-swatch" aria-hidden="true" />}
                {choice.label}
              </button>
            ))}
        </div>
      )}

      {events.map((choice, i) => {
        const on = selected.has(choice.id)
        return multiple ? (
          <button
            key={choice.id}
            role="checkbox"
            aria-checked={on}
            className={`choice-btn event${on ? ' is-selected' : ''}`}
            disabled={disabled}
            onClick={() => toggle(choice.id)}
            type="button"
          >
            <span className="choice-check" aria-hidden="true">
              {on ? '✓' : ''}
            </span>
            <span className="choice-number">{i + 1}</span>
            <span className="choice-label">{choice.label}</span>
          </button>
        ) : (
          <button
            key={choice.id}
            className="choice-btn event"
            disabled={disabled}
            onClick={() => onChoose([choice])}
            type="button"
          >
            <span className="choice-number">{i + 1}</span>
            <span className="choice-label">{choice.label}</span>
          </button>
        )
      })}

      {time && onOtherTime && (
        <div className="choice-other">
          <label className="choice-other-label" htmlFor={pickerId}>
            {t.otherTime}
          </label>
          <input
            id={pickerId}
            className="choice-time-input"
            type="datetime-local"
            value={otherTime}
            min={pickerMin(new Date())}
            disabled={disabled}
            onChange={(event) => setOtherTime(event.target.value)}
          />
          <button
            className="pending-btn confirm"
            disabled={disabled || other === null}
            onClick={() => other !== null && onOtherTime(other)}
            type="button"
          >
            {t.useTime}
          </button>
        </div>
      )}

      <div className="choice-actions">
        {multiple && (
          <>
            <button
              className="pending-btn confirm"
              disabled={disabled || picked.length === 0}
              onClick={() => onChoose(picked)}
              type="button"
            >
              {removes ? t.remove(picked.length) : t.pick(picked.length)}
            </button>
            <button
              className="pending-btn reject"
              disabled={disabled}
              onClick={() => setSelected(allPicked ? new Set() : new Set(events.map((c) => c.id)))}
              type="button"
            >
              {allPicked ? t.clear : t.selectAll}
            </button>
          </>
        )}
        {cancel && (
          <button
            className="pending-btn reject"
            disabled={disabled}
            onClick={() => onChoose([cancel])}
            type="button"
          >
            {cancel.label}
          </button>
        )}
      </div>
    </div>
  )
}
