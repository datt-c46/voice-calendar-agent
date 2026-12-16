import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useAction, type Outcome } from '../../hooks/useAction'
import { useText } from '../../hooks/useText'
import { smoothly } from '../../look/look'
import { Button, OutcomeText, Row, type RowTexts } from './controls'

/** Something to do right away with one click. */
export function ActionRow({
  button,
  progress,
  onRun,
  ...texts
}: RowTexts & {
  button: string
  progress?: string
  onRun: () => Promise<Outcome>
}): React.JSX.Element {
  const { settings: t } = useText()
  const { busy, outcome, run } = useAction()
  const id = useId()
  const said = useRef<HTMLDivElement>(null)

  // The button may be at the lower edge of the dialog, where what comes under it would not be seen.
  useEffect(() => {
    if (busy || outcome) said.current?.scrollIntoView({ block: 'nearest', behavior: smoothly() })
  }, [busy, outcome])

  return (
    <Row
      {...texts}
      id={id}
      below={
        <div ref={said} className="settings-outcome">
          <OutcomeText outcome={outcome} progress={busy && (progress ?? t.working)} />
        </div>
      }
    >
      <Button busy={busy} onClick={() => void run(onRun)} aria-describedby={`${id}-label`}>
        {button}
      </Button>
    </Row>
  )
}

/** Something that is hard to take back: it asks first, in place. */
export function ConfirmRow({
  button,
  question,
  confirm,
  typed,
  onConfirm,
  ...texts
}: RowTexts & {
  button: string
  /** What will happen. */
  question: string
  /** The button that does it. */
  confirm: string
  /** A text the user has to type first, and the name of its field. */
  typed?: { label: string; text: string }
  onConfirm: () => Promise<Outcome>
}): React.JSX.Element {
  const { settings: t } = useText()
  const { busy, outcome, run, clear } = useAction()
  const [open, setOpen] = useState(false)
  const [entered, setEntered] = useState('')
  const opener = useRef<HTMLButtonElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const id = useId()
  const ready = !typed || entered.trim().toLowerCase() === typed.text.toLowerCase()

  // The safe choice, or the field to fill in, gets the focus.
  useEffect(() => {
    if (open) form.current?.querySelector<HTMLElement>('input, button')?.focus()
  }, [open])

  function close(): void {
    setOpen(false)
    setEntered('')
    opener.current?.focus()
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!ready || busy) return
    const result = await run(onConfirm)
    if (result === null || result.ok) close()
  }

  return (
    <Row
      {...texts}
      id={id}
      below={
        <>
          {open && (
            <form
              ref={form}
              className="settings-confirm"
              aria-labelledby={`${id}-label`}
              onSubmit={(event) => void submit(event)}
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return
                event.preventDefault() // closes the question, not the dialog
                if (!busy) close()
              }}
            >
              <p id={`${id}-question`}>{question}</p>
              {typed && (
                <input
                  className="settings-control"
                  aria-label={typed.label}
                  aria-describedby={`${id}-question`}
                  value={entered}
                  readOnly={busy}
                  onChange={(event) => setEntered(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              )}
              <div className="settings-buttons">
                <Button busy={busy} onClick={close}>
                  {t.cancel}
                </Button>
                <Button
                  type="submit"
                  kind="danger"
                  busy={busy}
                  disabled={!ready}
                  aria-describedby={`${id}-question`}
                >
                  {confirm}
                </Button>
              </div>
            </form>
          )}
          <OutcomeText outcome={outcome} progress={busy && t.working} />
        </>
      }
    >
      <Button
        ref={opener}
        busy={busy}
        aria-expanded={open}
        aria-describedby={`${id}-label`}
        onClick={() => {
          clear()
          if (open) close()
          else setOpen(true)
        }}
      >
        {button}
      </Button>
    </Row>
  )
}
