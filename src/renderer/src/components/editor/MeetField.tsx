import { useRef } from 'react'
import { flushSync } from 'react-dom'
import { useText } from '../../hooks/useText'
import { webUrl } from '../../utils/links'
import { VideoIcon } from '../eventIcons'
import { PlusIcon, TrashIcon } from '../icons'

interface MeetFieldProps {
  /** Link of the call the event has already. */
  url: string | undefined
  /** It is to have a call. */
  wanted: boolean
  onChange: (wanted: boolean) => void
}

/** The video call of an event: the one it has, or a Google Meet that is made when the form is saved. */
export function MeetField({ url, wanted, onChange }: MeetFieldProps): React.JSX.Element {
  const { editor } = useText()
  const t = editor.meet
  const buttonRef = useRef<HTMLButtonElement>(null)
  const link = webUrl(url)
  /** One button takes the place of the other, and the focus with it. */
  const change = (next: boolean): void => {
    flushSync(() => onChange(next))
    buttonRef.current?.focus()
  }

  if (!wanted) {
    return (
      <button
        ref={buttonRef}
        className="link-btn editor-add"
        type="button"
        onClick={() => change(true)}
      >
        <PlusIcon /> {t.add}
      </button>
    )
  }
  return (
    <div className="editor-field">
      <span className="editor-label">{t.label}</span>
      <div className="editor-fixed editor-call">
        <VideoIcon />
        {link ? (
          <a href={link} target="_blank" rel="noreferrer noopener">
            {link.replace(/^https?:\/\//, '')}
          </a>
        ) : (
          <span>{t.pending}</span>
        )}
        <button
          ref={buttonRef}
          className="editor-icon-btn"
          type="button"
          onClick={() => change(false)}
          aria-label={t.remove}
          title={t.remove}
        >
          <TrashIcon />
        </button>
      </div>
    </div>
  )
}
