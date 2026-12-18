import { useId, type ComponentProps, type ReactNode } from 'react'
import type { Outcome } from '../../hooks/useAction'

/** Settings that belong together. */
export function Section({
  title,
  about,
  children
}: {
  title?: string
  /** What they are for. */
  about?: string
  children: ReactNode
}): React.JSX.Element {
  const id = useId()
  return (
    <section className="settings-section" aria-labelledby={title ? id : undefined}>
      {title && <h4 id={id}>{title}</h4>}
      {about && <p className="settings-hint">{about}</p>}
      <div className="settings-card">{children}</div>
    </section>
  )
}

export interface RowTexts {
  label: string
  hint?: string
  /** The hint says that something is on. */
  on?: boolean
  /** Why the last change could not be made. */
  error?: string
  /** The name a guide of Help shows this row by (`data-spot`, SettingsDialog `spot`). */
  spot?: string
}

interface RowProps extends RowTexts {
  /** The ids of the parts: `id` (the control), `${id}-label` and `${id}-hint`. */
  id: string
  /** The label names the control; otherwise it is a plain text. */
  labelled?: boolean
  children?: ReactNode
  /** Goes under both the texts and the control. */
  below?: ReactNode
}

/** One setting: what it is on the left, its control on the right (below it in a narrow window). */
export function Row({
  label,
  hint,
  on = false,
  error,
  id,
  labelled = false,
  children,
  below,
  spot
}: RowProps): React.JSX.Element {
  return (
    <div className="settings-row" data-spot={spot}>
      <div className="settings-row-text">
        {labelled ? (
          <label htmlFor={id}>{label}</label>
        ) : (
          <span id={`${id}-label`} className="settings-label">
            {label}
          </span>
        )}
        {hint && (
          <p id={`${id}-hint`} className={`settings-hint${on ? ' is-on' : ''}`}>
            {hint}
          </p>
        )}
        {error && (
          <p className="settings-error" role="alert">
            {error}
          </p>
        )}
      </div>
      {children && <div className="settings-row-control">{children}</div>}
      {below && <div className="settings-row-below">{below}</div>}
    </div>
  )
}

const hintId = (id: string, hint?: string): string | undefined => (hint ? `${id}-hint` : undefined)

export function SwitchRow({
  checked,
  disabled,
  onChange,
  below,
  ...texts
}: RowTexts & {
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
  below?: ReactNode
}): React.JSX.Element {
  const id = useId()
  return (
    <Row {...texts} id={id} labelled below={below}>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="settings-switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        aria-describedby={hintId(id, texts.hint)}
      />
    </Row>
  )
}

export interface Option {
  value: string
  label: string
  /** Language of the label, when it is not the one of the app. */
  lang?: string
}

export function SelectRow({
  value,
  options,
  disabled,
  onChange,
  below,
  ...texts
}: RowTexts & {
  value: string
  options: ReadonlyArray<Option | { label: string; options: Option[] }>
  disabled?: boolean
  onChange: (value: string) => void
  below?: ReactNode
}): React.JSX.Element {
  const id = useId()
  const option = (item: Option): React.JSX.Element => (
    <option key={item.value} value={item.value} lang={item.lang}>
      {item.label}
    </option>
  )
  return (
    <Row {...texts} id={id} labelled below={below}>
      <select
        id={id}
        className="settings-control"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={hintId(id, texts.hint)}
      >
        {options.map((item) =>
          'options' in item ? (
            <optgroup key={item.label} label={item.label}>
              {item.options.map(option)}
            </optgroup>
          ) : (
            option(item)
          )
        )}
      </select>
    </Row>
  )
}

/** A few short choices, all visible at once. One that cannot be taken now is disabled, and the hint says why. */
export function ChoiceRow<T extends string | number>({
  value,
  options,
  onChange,
  below,
  ...texts
}: RowTexts & {
  value: T
  /** `about`: a few words under the label. */
  options: ReadonlyArray<{ value: T; label: string; about?: string; disabled?: boolean }>
  onChange: (value: T) => void
  below?: ReactNode
}): React.JSX.Element {
  const id = useId()
  return (
    <Row {...texts} id={id} below={below}>
      <div
        className="settings-choices"
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        aria-describedby={hintId(id, texts.hint)}
      >
        {options.map((item) => (
          <label key={item.value}>
            <input
              type="radio"
              name={id}
              value={item.value}
              checked={item.value === value}
              disabled={item.disabled}
              onChange={() => onChange(item.value)}
            />
            <span>{item.label}</span>
            {item.about && <small>{item.about}</small>}
          </label>
        ))}
      </div>
    </Row>
  )
}

export function SliderRow({
  value,
  min,
  max,
  step,
  display,
  onChange,
  ...texts
}: RowTexts & {
  value: number
  min: number
  max: number
  step: number
  /** The value in words, e.g. "80%". */
  display: string
  onChange: (value: number) => void
}): React.JSX.Element {
  const id = useId()
  return (
    <Row {...texts} id={id} labelled>
      <div className="settings-slider">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-valuetext={display}
          aria-describedby={hintId(id, texts.hint)}
        />
        <output htmlFor={id}>{display}</output>
      </div>
    </Row>
  )
}

/** While `busy` the button stays focusable but does nothing, so the keyboard does not lose its place. */
export function Button({
  busy = false,
  kind,
  onClick,
  ...rest
}: ComponentProps<'button'> & {
  busy?: boolean
  kind?: 'primary' | 'danger'
}): React.JSX.Element {
  return (
    <button
      type="button"
      {...rest}
      className={`btn settings-btn${kind ? ` btn-${kind}` : ''}`}
      aria-disabled={busy || undefined}
      onClick={(event) => {
        if (busy) event.preventDefault()
        else onClick?.(event)
      }}
    />
  )
}

/** Always on the page, so screen readers notice the text that appears in it. */
export function OutcomeText({
  outcome,
  progress
}: {
  outcome: Outcome
  /** What is going on right now. */
  progress?: string | false
}): React.JSX.Element {
  return (
    <>
      <p className="settings-feedback" role="status">
        {progress || (outcome?.ok ? outcome.text : '')}
      </p>
      {outcome && !outcome.ok && (
        <p className="settings-error" role="alert">
          {outcome.text}
        </p>
      )}
    </>
  )
}
