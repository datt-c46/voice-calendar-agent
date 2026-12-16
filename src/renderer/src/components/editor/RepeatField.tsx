import { useId, useState } from 'react'
import {
  EVENT_REPEATS,
  MAX_REPEAT_COUNT,
  MAX_REPEAT_INTERVAL,
  WEEKDAYS,
  type CalendarEventDTO
} from '../../../../shared/backend'
import { useText } from '../../hooks/useText'
import { repeatsAnew, type EventForm } from '../../utils/eventDetails'
import { formatEventDay } from '../../utils/eventFormat'
import { eventTimes, isDate } from '../../utils/eventTimes'
import {
  firstDay,
  monthChoices,
  REPEAT_CHOICES,
  repeatText,
  ruleProblem,
  ruleText,
  tickedDays,
  wantedRule,
  weekdayInMonth,
  withDay,
  withEnd,
  withRepeat,
  type RuleForm,
  type RuleProblem
} from '../../utils/repeatRules'
import { Problem, Select } from './controls'

interface RepeatFieldProps {
  event: CalendarEventDTO
  form: EventForm
  problem: RuleProblem | null
  describedBy?: string
  onChange: (patch: Partial<EventForm>) => void
}

const ENDS: readonly RuleForm['end'][] = ['never', 'until', 'count']

/** How an event repeats: one of the simple ways, or the own rule, which stays folded away until it is wanted. */
export function RepeatField(props: RepeatFieldProps): React.JSX.Element {
  const { event, form, problem, describedBy, onChange } = props
  const { editor: t, event: eventText } = useText()
  const id = useId()
  const [open, setOpen] = useState(false)

  if (form.repeat === 'custom') {
    return (
      <div className="editor-field">
        <span className="editor-label">{t.repeat}</span>
        <p className="editor-fixed">{t.repeatCustom}</p>
        <p className="editor-hint">{t.repeatCustomHint}</p>
      </div>
    )
  }

  const names = { ...eventText.repeats, none: t.repeatNone, own: t.rule.own }
  return (
    <div className="editor-field">
      <label htmlFor={`${id}-repeat`}>{t.repeat}</label>
      <Select
        id={`${id}-repeat`}
        value={form.repeat}
        options={REPEAT_CHOICES.map((repeat) => [repeat, names[repeat]] as const)}
        describedBy={describedBy}
        onChange={(repeat) => {
          onChange(withRepeat(form, repeat))
          setOpen(repeat === 'own')
        }}
      />
      {form.repeat === 'own' && form.rule && (
        <OwnRule
          event={event}
          form={form}
          rule={form.rule}
          problem={problem}
          open={open}
          onToggle={setOpen}
          onChange={(rule) => onChange({ rule })}
        />
      )}
    </div>
  )
}

interface OwnRuleProps {
  event: CalendarEventDTO
  form: EventForm
  rule: RuleForm
  problem: RuleProblem | null
  open: boolean
  onToggle: (open: boolean) => void
  onChange: (rule: RuleForm) => void
}

function OwnRule(props: OwnRuleProps): React.JSX.Element {
  const { event, form, rule, problem, open, onToggle, onChange } = props
  const { editor, event: eventText } = useText()
  const t = editor.rule
  const id = useId()
  const errorId = `${id}-error`
  // While another start is typed, the old one still says what can be chosen.
  const typed = form.times.startDate
  const start = isDate(typed) ? typed : eventTimes(event).startDate
  const isNew = repeatsAnew(event, form)
  const asked = ruleProblem(form, start) ? null : wantedRule(form, start)
  const words = isNew ? asked && ruleText(asked) : repeatText(event)
  const first = isNew ? firstDay(asked, start) : null
  const units = t.units[Number(rule.interval) === 1 ? 'one' : 'many']
  const days = tickedDays(rule, start)
  const onDays = monthChoices(start)
  const change = (patch: Partial<RuleForm>): void => onChange({ ...rule, ...patch })
  const isWrong = (what: RuleProblem): object => ({
    'aria-invalid': problem === what,
    'aria-describedby': problem === what ? errorId : undefined
  })

  return (
    <details className="editor-rule" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary
        onClick={(e) => {
          // Not by itself: what is wrong in there would stay folded away at the next save.
          e.preventDefault()
          onToggle(!open)
        }}
      >
        {words ?? t.own}
      </summary>
      <div className="editor-rule-body">
        <div className="editor-line">
          <label htmlFor={`${id}-interval`}>{t.every}</label>
          <input
            id={`${id}-interval`}
            className="editor-control editor-number"
            type="number"
            min={1}
            max={MAX_REPEAT_INTERVAL}
            value={rule.interval}
            {...isWrong('interval')}
            onChange={(e) => change({ interval: e.target.value })}
          />
          <Select
            className="editor-unit"
            label={t.unit}
            value={rule.every}
            options={EVENT_REPEATS.map((every) => [every, units[every]] as const)}
            onChange={(every) => change({ every })}
          />
        </div>
        {rule.every === 'weekly' && (
          <fieldset className="editor-line">
            <legend>{t.days}</legend>
            <div className="editor-days">
              {WEEKDAYS.map((day) => (
                <label key={day}>
                  <input
                    type="checkbox"
                    aria-label={eventText.longWeekdays[day]}
                    checked={days.includes(day)}
                    onChange={() => onChange(withDay(rule, day, start))}
                  />
                  {eventText.weekdays[day]}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {rule.every === 'monthly' && (
          <div className="editor-line">
            <label htmlFor={`${id}-month`}>{t.inMonth}</label>
            <Select
              id={`${id}-month`}
              value={onDays.includes(rule.inMonth) ? rule.inMonth : onDays[onDays.length - 1]}
              options={onDays.map((on) => {
                if (on === 'date') return [on, t.onDate(Number(start.slice(8)))] as const
                const { day, week } = weekdayInMonth(start, on)
                return [on, t.onWeekday(eventText.weekdayOfMonth(day, week))] as const
              })}
              onChange={(inMonth) => change({ inMonth })}
            />
          </div>
        )}
        <div className="editor-line">
          <label htmlFor={`${id}-end`}>{t.end}</label>
          <Select
            id={`${id}-end`}
            value={rule.end}
            options={ENDS.map((end) => [end, t.ends[end]] as const)}
            onChange={(end) => onChange(withEnd(rule, end, start))}
          />
          {rule.end === 'until' && (
            <input
              className="editor-control editor-date"
              type="date"
              max="2999-12-31"
              value={rule.until}
              aria-label={t.until}
              {...isWrong('until')}
              onChange={(e) => change({ until: e.target.value })}
            />
          )}
          {rule.end === 'count' && (
            <>
              <input
                className="editor-control editor-number"
                type="number"
                min={1}
                max={MAX_REPEAT_COUNT}
                value={rule.count}
                aria-label={t.count}
                {...isWrong('count')}
                onChange={(e) => change({ count: e.target.value })}
              />
              <span className="editor-before">{t.times}</span>
            </>
          )}
        </div>
        {problem && (
          <Problem id={errorId}>
            {problem === 'until'
              ? t.untilRange
              : t.range(problem === 'interval' ? MAX_REPEAT_INTERVAL : MAX_REPEAT_COUNT)}
          </Problem>
        )}
        {first && <p className="editor-hint">{t.first(formatEventDay(first))}</p>}
      </div>
    </details>
  )
}
