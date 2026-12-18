import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useText } from '../hooks/useText'

export function WorkspaceDialog({
  title,
  status,
  wide = false,
  className,
  lightDismiss = false,
  onClose,
  children
}: {
  title: string
  /** Announced when it changes, e.g. "Saved". */
  status?: string
  /** A large dialog of a fixed size, whose content does its own scrolling. */
  wide?: boolean
  /** More classes of the dialog, for its own measures. */
  className?: string
  /** A click beside it closes it, as Escape does. Its content has to cover all of it. */
  lightDismiss?: boolean
  onClose: () => void
  children: ReactNode
}): React.JSX.Element {
  const t = useText()
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  /** Where the last press began: one that began inside and ended beside it is no click beside it. */
  const pressedBeside = useRef(false)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={ref}
      className={['workspace-dialog', wide && 'is-wide', className].filter(Boolean).join(' ')}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // What lies around the dialog belongs to the dialog itself; its content covers all of the rest.
      onPointerDown={(event) => {
        pressedBeside.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        if (lightDismiss && pressedBeside.current && event.target === event.currentTarget) onClose()
      }}
    >
      <header className="dialog-heading">
        <h2 id={titleId}>{title}</h2>
        {status !== undefined && (
          <p className="dialog-status" role="status">
            {status}
          </p>
        )}
        <button className="dialog-close" type="button" onClick={onClose} aria-label={t.app.close}>
          ×
        </button>
      </header>
      <div className="dialog-body">{children}</div>
    </dialog>
  )
}
