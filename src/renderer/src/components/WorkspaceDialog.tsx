import { useLayoutEffect, useRef, type ReactNode } from 'react'

export type WorkspacePanel = 'history' | 'settings'

export function WorkspaceDialog({
  title,
  onClose,
  children
}: {
  title: string
  onClose: () => void
  children: ReactNode
}): React.JSX.Element {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={ref}
      className="workspace-dialog"
      aria-labelledby="panel-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <header className="dialog-heading">
        <h2 id="panel-title">{title}</h2>
        <button className="dialog-close" type="button" onClick={onClose} aria-label="Đóng bảng">
          ×
        </button>
      </header>
      <div className="dialog-body">{children}</div>
    </dialog>
  )
}
