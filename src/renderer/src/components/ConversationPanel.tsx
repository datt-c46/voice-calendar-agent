import { useEffect, useMemo, useRef, useState } from 'react'
import type { ConversationSummary } from '../../../shared/backend'
import { useAction } from '../hooks/useAction'
import type { ConversationFeed } from '../hooks/useConversations'
import { useNow } from '../hooks/useNow'
import { useText } from '../hooks/useText'
import { byPeriod, dateOf, dateTimeOf } from '../utils/conversations'
import { PlusIcon, TrashIcon } from './icons'
import { WorkspaceDialog } from './WorkspaceDialog'
import './conversation-panel.css'

interface ConversationListProps {
  feed: ConversationFeed
  /** The conversation on screen; undefined: a new one, which the server does not know yet. */
  current: string | undefined
  onNew: () => void
  onOpen: (id: string) => void
  onDeleted: (id: string) => void
}

/**
 * The conversations, in a panel over the window that its button in the header opens. Escape, a click beside it, or a
 * choice in it closes it.
 */
export function ConversationPanel({
  onClose,
  ...list
}: ConversationListProps & { onClose: () => void }): React.JSX.Element {
  const { conversations: t } = useText()
  return (
    <WorkspaceDialog title={t.title} className="conversation-panel" lightDismiss onClose={onClose}>
      <ConversationList {...list} />
    </WorkspaceDialog>
  )
}

function ConversationList({
  feed,
  current,
  onNew,
  onOpen,
  onDeleted
}: ConversationListProps): React.JSX.Element {
  const { conversations: t } = useText()
  const now = useNow()
  const { items, hasMore, loadingMore, failed, loadMore } = feed
  const groups = useMemo(() => byPeriod(items ?? [], now), [items, now])
  const listRef = useRef<HTMLDivElement>(null)
  const loading = loadingMore || (items === null && !failed)
  // It opens at the conversation on screen, or at the button for a new one.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[aria-current]')?.focus()
  }, [])

  async function remove(id: string): Promise<void> {
    const buttons = [...listRef.current!.querySelectorAll<HTMLElement>('[data-conversation]')]
    const at = buttons.findIndex((button) => button.dataset.conversation === id)
    await feed.remove(id)
    onDeleted(id)
    // The focus goes down with the row, unless the user has moved on to something else.
    const focused = document.activeElement
    if (focused === document.body || buttons[at]?.closest('li')?.contains(focused))
      (buttons[at + 1] ?? buttons[at - 1])?.focus()
  }

  return (
    <div className="conversations" ref={listRef}>
      <button
        className="conversation-new"
        type="button"
        data-conversation=""
        aria-current={current === undefined || undefined}
        onClick={onNew}
      >
        <PlusIcon size={16} />
        {t.start}
      </button>
      <div className="conversation-scroll" aria-busy={loading}>
        {groups.map((group) => (
          <section key={group.period} aria-label={t.periods[group.period]}>
            <h3 className="conversation-period">{t.periods[group.period]}</h3>
            <ul className="conversation-list">
              {group.items.map((item) => (
                <ConversationRow
                  key={item.id}
                  item={item}
                  current={item.id === current}
                  onOpen={() => onOpen(item.id)}
                  onRemove={() => remove(item.id)}
                />
              ))}
            </ul>
          </section>
        ))}
        <p className="conversation-note" role="status">
          {loading && t.loading}
          {items?.length === 0 && !hasMore && t.none}
        </p>
        {failed && (
          <p className="conversation-note" role="alert">
            {t.failed}
          </p>
        )}
        {(failed || (hasMore && !loadingMore)) && (
          <button
            className="link-btn conversation-more"
            type="button"
            onClick={() => void loadMore()}
          >
            {failed ? t.retry : t.more}
          </button>
        )}
      </div>
    </div>
  )
}

interface ConversationRowProps {
  item: ConversationSummary
  /** It is the one on screen. */
  current: boolean
  onOpen: () => void
  /** Deletes it; throws when that failed. */
  onRemove: () => Promise<void>
}

function ConversationRow({
  item,
  current,
  onOpen,
  onRemove
}: ConversationRowProps): React.JSX.Element {
  const { conversations: t } = useText()
  const [asking, setAsking] = useState(false)
  const { busy, outcome, run, clear } = useAction()
  const removeRef = useRef<HTMLButtonElement>(null)
  const title = item.title.trim() || t.untitled
  const date = dateOf(item.createdAt)

  function cancel(): void {
    setAsking(false)
    clear()
    removeRef.current?.focus()
  }

  return (
    <li>
      <div className="conversation-row">
        <button
          className="conversation-open"
          type="button"
          data-conversation={item.id}
          aria-current={current || undefined}
          title={`${title}\n${dateTimeOf(item.createdAt)}`.trim()}
          onClick={onOpen}
        >
          <span className="conversation-title">{title}</span>
          {date && <time dateTime={item.createdAt}>{` - ${date}`}</time>}
        </button>
        <button
          ref={removeRef}
          className="conversation-remove"
          type="button"
          aria-label={t.remove(title)}
          title={t.removeConfirm}
          aria-expanded={asking}
          onClick={() => (asking ? cancel() : setAsking(true))}
        >
          <TrashIcon size={15} />
        </button>
      </div>
      {asking && (
        <div className="conversation-confirm" role="group" aria-label={t.removeTitle}>
          <strong>{t.removeTitle}</strong>
          <p>{t.removeText}</p>
          {outcome && <p role="alert">{outcome.text}</p>}
          <div className="conversation-confirm-actions">
            <button className="btn btn-sm" type="button" autoFocus onClick={cancel}>
              {t.cancel}
            </button>
            <button
              className="btn btn-sm is-danger"
              type="button"
              aria-disabled={busy}
              onClick={() =>
                void run(async () => {
                  await onRemove()
                  return null
                })
              }
            >
              {t.removeConfirm}
            </button>
          </div>
        </div>
      )}
    </li>
  )
}
