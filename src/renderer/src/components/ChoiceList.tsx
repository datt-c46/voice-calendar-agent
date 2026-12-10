import React, { useState } from 'react'
import type { AgentChoiceDTO } from '../../../shared/backend'

interface ChoiceListProps {
  choices: AgentChoiceDTO[]
  /** Several events can be ticked, then sent together (delete questions). */
  multiple: boolean
  /** Verb of the submit button: "Xóa". */
  verb: string
  disabled: boolean
  onChoose: (picked: AgentChoiceDTO[]) => void
}

/**
 * Answer buttons of the agent's "which event?" question. Single mode: a click answers. Multiple mode: rows toggle,
 * then "Xóa N lịch đã chọn" sends them together; "Chọn tất cả" ticks every row.
 */
export const ChoiceList: React.FC<ChoiceListProps> = ({
  choices,
  multiple,
  verb,
  disabled,
  onChoose
}) => {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  const events = choices.filter((c) => c.kind === 'event')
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
      aria-label={multiple ? 'Chọn một hoặc nhiều lịch' : 'Chọn một lịch'}
    >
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

      <div className="choice-actions">
        {multiple && (
          <>
            <button
              className="pending-btn confirm"
              disabled={disabled || picked.length === 0}
              onClick={() => onChoose(picked)}
              type="button"
            >
              {picked.length > 0
                ? `${verb} ${picked.length} lịch đã chọn`
                : `Đánh dấu lịch cần ${verb.toLowerCase()}`}
            </button>
            <button
              className="pending-btn reject"
              disabled={disabled}
              onClick={() => setSelected(allPicked ? new Set() : new Set(events.map((c) => c.id)))}
              type="button"
            >
              {allPicked ? 'Bỏ chọn' : 'Chọn tất cả'}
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
