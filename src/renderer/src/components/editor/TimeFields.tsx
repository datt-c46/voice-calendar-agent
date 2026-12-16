import { useId, useRef, type FocusEvent } from 'react'
import { useText } from '../../hooks/useText'
import type { TimesProblem } from '../../utils/eventDetails'
import { eventWhen } from '../../utils/eventFormat'
import {
  isDate,
  startingAt,
  timesProblem,
  withAllDay,
  zonedTimes,
  type EventTimes,
  type WallTime
} from '../../utils/eventTimes'
import { ClockIcon } from '../icons'
import { Problem } from './controls'

interface TimeFieldsProps {
  times: EventTimes
  timeZone: string
  problem: TimesProblem | null
  onChange: (times: EventTimes) => void
}

/**
 * When an event starts and ends. A date field may show the month first, so the line below says the day and its weekday
 * in the language of the app.
 */
export function TimeFields(props: TimeFieldsProps): React.JSX.Element {
  const { times, timeZone, problem, onChange } = props
  const { editor, event } = useText()
  const t = editor.times
  const errorId = useId()
  /** The times from before the start was edited, while it has the focus: the end follows it from there. */
  const before = useRef<EventTimes | null>(null)
  const isComplete = timesProblem(times, timeZone) !== 'time'
  const when = isComplete ? eventWhen(zonedTimes(times, timeZone)) : null
  const words = { time: t.missing, order: t.order, day: t.day }
  const isMissing = problem === 'time'
  const isOrder = problem === 'order'
  const common = { allDay: times.allDay, errorId: problem ? errorId : undefined }

  return (
    <div className="editor-field">
      <div className="editor-times">
        <Edge
          {...common}
          label={t.start}
          names={[t.startDate, t.startTime]}
          at={{ date: times.startDate, time: times.startTime }}
          isWrong={[
            problem === 'day' || (isMissing && !isDate(times.startDate)),
            isMissing && !times.startTime
          ]}
          onEnter={() => (before.current = times)}
          onLeave={() => (before.current = null)}
          onChange={(start) => onChange(startingAt(before.current ?? times, start))}
        />
        <Edge
          {...common}
          label={t.end}
          names={[t.endDate, t.endTime]}
          at={{ date: times.endDate, time: times.endTime }}
          isWrong={[
            isOrder || (isMissing && !isDate(times.endDate)),
            isOrder || (isMissing && !times.endTime)
          ]}
          onChange={({ date, time }) => onChange({ ...times, endDate: date, endTime: time })}
        />
      </div>
      {problem && <Problem id={errorId}>{words[problem]}</Problem>}
      <div className="editor-when">
        {when && (
          <p>
            <ClockIcon /> <strong>{when.time}</strong> {when.day}
          </p>
        )}
        <label className="editor-check">
          <input
            type="checkbox"
            checked={times.allDay}
            onChange={(e) => onChange(withAllDay(times, e.target.checked))}
          />
          {event.allDay}
        </label>
      </div>
    </div>
  )
}

interface EdgeProps {
  label: string
  /** What a screen reader calls the date and the time. */
  names: readonly [date: string, time: string]
  at: WallTime
  allDay: boolean
  isWrong: readonly [date: boolean, time: boolean]
  errorId?: string
  onChange: (at: WallTime) => void
  /** The focus comes to the date or the time from elsewhere, and goes elsewhere again. */
  onEnter?: () => void
  onLeave?: () => void
}

/** The start of an event, or its end: a date and, unless it takes whole days, a time. */
function Edge(props: EdgeProps): React.JSX.Element {
  const { label, names, at, allDay, isWrong, errorId, onChange } = props
  const id = useId()
  const isOutside = (e: FocusEvent): boolean => !e.currentTarget.contains(e.relatedTarget)
  return (
    <div
      className="editor-edge"
      onFocus={(e) => isOutside(e) && props.onEnter?.()}
      onBlur={(e) => isOutside(e) && props.onLeave?.()}
    >
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="editor-control"
        type="date"
        // Four digits are a year: the next one goes to the time.
        max="2999-12-31"
        value={at.date}
        aria-label={names[0]}
        aria-invalid={isWrong[0]}
        aria-describedby={errorId}
        onChange={(e) => onChange({ ...at, date: e.target.value })}
      />
      {!allDay && (
        <input
          className="editor-control"
          type="time"
          value={at.time}
          aria-label={names[1]}
          aria-invalid={isWrong[1]}
          aria-describedby={errorId}
          onChange={(e) => onChange({ ...at, time: e.target.value })}
        />
      )}
    </div>
  )
}
