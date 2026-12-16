import type { ReactNode } from 'react'

type Option<T> = readonly [value: T, label: string]

interface SelectProps<T extends string> {
  id?: string
  /** Its name when no label on the page is tied to it. */
  label?: string
  className?: string
  value: T
  options: readonly Option<T>[]
  describedBy?: string
  onChange: (value: T) => void
}

export function Select<T extends string>(props: SelectProps<T>): React.JSX.Element {
  const { id, label, className = '', value, options, describedBy, onChange } = props
  return (
    <select
      id={id}
      className={`editor-control ${className}`}
      aria-label={label}
      aria-describedby={describedBy}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
    >
      {options.map(([option, text]) => (
        <option key={option} value={option}>
          {text}
        </option>
      ))}
    </select>
  )
}

interface SegmentsProps<T extends string> {
  /** Name of the group in the page. */
  name: string
  legend: string
  className?: string
  /** null: nothing is chosen yet. */
  value: T | null
  options: readonly Option<T>[]
  /** Those that can be chosen now; all of them unless told. */
  possible?: readonly T[]
  describedBy?: string
  onChange: (value: T) => void
  children?: ReactNode
}

/** A choice between two or three short options, side by side. */
export function Segments<T extends string>(props: SegmentsProps<T>): React.JSX.Element {
  const { name, legend, className = '', value, options, possible, describedBy, onChange } = props
  return (
    <fieldset className={`editor-field ${className}`} aria-describedby={describedBy}>
      <legend>{legend}</legend>
      <div className="editor-choices">
        {options.map(([option, text]) => (
          <label key={option}>
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              disabled={possible && !possible.includes(option)}
              onChange={() => onChange(option)}
            />
            {text}
          </label>
        ))}
      </div>
      {props.children}
    </fieldset>
  )
}

const bringIntoView = (shown: HTMLElement | null): void =>
  shown?.scrollIntoView({ block: 'nearest' })

/** Why a field cannot be saved as it is; it is read out, and comes into view, at once. */
export function Problem({ id, children }: { id?: string; children: ReactNode }): React.JSX.Element {
  return (
    <p id={id} ref={bringIntoView} className="editor-error" role="alert">
      {children}
    </p>
  )
}
