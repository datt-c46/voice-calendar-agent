import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useText } from '../hooks/useText'

export function WorkspaceDialog({
  title,
  status,
  wide = false,
  onClose,
  children
}: {
  title: string
  /** Announced when it changes, e.g. "Saved". */
  status?: string
  /** A large dialog of a fixed size, whose content does its own scrolling. */
  wide?: boolean
  onClose: () => void
  children: ReactNode
}): React.JSX.Element {
  const t = useText()
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={ref}
      className={`workspace-dialog${wide ? ' is-wide' : ''}`}
      aria-labelledby="panel-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <header className="dialog-heading">
        <h2 id="panel-title">{title}</h2>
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
