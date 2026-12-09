import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import type { JSX } from 'react'
import type {
  CalendarEventDTO,
  ConversationMessage,
  ConversationSummary,
  CursorPage,
  EventDateTime
} from '../../../shared/backend'
import { formatEventTime } from '../utils/eventFormat'
import { EventCard } from './EventCard'
import './history-panel.css'

type PageStatus = 'loading' | 'ready' | 'error'
type FetchPage<T> = (cursor?: string) => Promise<CursorPage<T>>
type ItemGuard<T> = (value: unknown) => value is T

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isOptionalText(value: unknown): boolean {
  return value === undefined || typeof value === 'string'
}

function isEventTime(value: unknown): value is EventDateTime {
  return (
    isRecord(value) &&
    typeof value.dateTime === 'string' &&
    typeof value.timeZone === 'string' &&
    isOptionalText(value.date)
  )
}

function isEvent(value: unknown): value is CalendarEventDTO {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.summary === 'string' &&
    typeof value.allDay === 'boolean' &&
    isEventTime(value.start) &&
    isEventTime(value.end) &&
    isOptionalText(value.description) &&
    isOptionalText(value.location) &&
    isOptionalText(value.htmlLink) &&
    (value.provider === 'google' || value.provider === 'local') &&
    (value.status === 'confirmed' || value.status === 'tentative' || value.status === 'cancelled')
  )
}

function isSummary(value: unknown): value is ConversationSummary {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.title === 'string' &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string' &&
    isOptionalText(value.lastMessage)
  )
}

function isMessage(value: unknown): value is ConversationMessage {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    (value.role === 'user' || value.role === 'assistant') &&
    typeof value.content === 'string' &&
    typeof value.createdAt === 'string' &&
    (value.events === undefined ||
      (Array.isArray(value.events) && [...value.events].every(isEvent)))
  )
}

function isPage<T>(value: unknown, isItem: ItemGuard<T>): value is CursorPage<T> {
  return (
    isRecord(value) &&
    (value.nextCursor === null ||
      (typeof value.nextCursor === 'string' && value.nextCursor.length > 0)) &&
    Array.isArray(value.items) &&
    [...value.items].every(isItem)
  )
}

interface PageView<T> extends CursorPage<T> {
  status: PageStatus
  loadMore: () => void
}

function usePages<T extends { id: string }>(
  fetchPage: FetchPage<T>,
  isItem: ItemGuard<T>
): PageView<T> {
  const [page, setPage] = useState<CursorPage<T>>({ items: [], nextCursor: null })
  const [status, setStatus] = useState<PageStatus>('loading')
  const pending = useRef<symbol | null>(null)

  const read = useCallback(
    async (cursor?: string) => {
      if (pending.current) return
      const request = Symbol()
      pending.current = request
      try {
        const result: unknown = await fetchPage(cursor)
        if (pending.current !== request) return
        if (!isPage(result, isItem) || result.nextCursor === cursor) {
          setStatus('error')
          return
        }
        setPage((previous) => {
          const items = new Map(previous.items.map((item) => [item.id, item]))
          for (const item of result.items) items.set(item.id, item)
          return { items: [...items.values()], nextCursor: result.nextCursor }
        })
        setStatus('ready')
      } catch {
        if (pending.current === request) setStatus('error')
      } finally {
        if (pending.current === request) pending.current = null
      }
    },
    [fetchPage, isItem]
  )

  useLayoutEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (active) void read()
    })
    return () => {
      active = false
      pending.current = null
    }
  }, [read])

  function loadMore(): void {
    if (status === 'loading' || (status === 'ready' && page.nextCursor === null)) return
    setStatus('loading')
    void read(page.nextCursor ?? undefined)
  }

  return { ...page, status, loadMore }
}

interface PageControlsProps {
  subject: 'cuộc trò chuyện' | 'tin nhắn'
  status: PageStatus
  hasMore: boolean
  empty: boolean
  loadMore: () => void
}

function PageControls({
  subject,
  status,
  hasMore,
  empty,
  loadMore
}: PageControlsProps): JSX.Element {
  const loading = status === 'loading'
  const failed = status === 'error'
  return (
    <div className="history-feedback">
      <p role="status">
        {loading && `Đang tải ${subject}…`}
        {status === 'ready' && empty && !hasMore && `Chưa có ${subject} nào.`}
      </p>
      {failed && <p role="alert">Không thể tải {subject}.</p>}
      {(hasMore || failed) && (
        <button className="btn" type="button" disabled={loading} onClick={loadMore}>
          {failed ? 'Thử lại' : `Tải thêm ${subject}`}
        </button>
      )}
    </div>
  )
}

function conversationTitle(conversation: ConversationSummary): string {
  return conversation.title.trim() || 'Cuộc trò chuyện chưa có tên'
}

interface DetailProps {
  conversation: ConversationSummary
  onBack: () => void
  onDeleted: (id: string) => void
}

function ConversationDetail({ conversation, onBack, onDeleted }: DetailProps): JSX.Element {
  const { id } = conversation
  const fetchMessages = useCallback<FetchPage<ConversationMessage>>(
    (cursor) => window.api.listConversationMessages(cursor === undefined ? { id } : { id, cursor }),
    [id]
  )
  const messages = usePages(fetchMessages, isMessage)
  const [deletion, setDeletion] = useState<'idle' | 'confirm' | 'pending' | 'error'>('idle')
  const deleting = deletion === 'pending'
  const deletePending = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const deleteButton = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const confirmationId = useId()
  const title = conversationTitle(conversation)

  useLayoutEffect(() => {
    heading.current?.focus()
    return () => {
      deletePending.current = false
    }
  }, [])

  useLayoutEffect(() => {
    if (deletion === 'confirm') cancelButton.current?.focus()
  }, [deletion])

  async function confirmDelete(): Promise<void> {
    if (deletePending.current) return
    deletePending.current = true
    setDeletion('pending')
    try {
      await window.api.deleteConversation(id)
    } catch {
      if (deletePending.current) {
        deletePending.current = false
        setDeletion('error')
      }
      return
    }
    onDeleted(id)
  }

  return (
    <section className="history-detail" aria-labelledby={`${confirmationId}-title`}>
      <h3 id={`${confirmationId}-title`} className="history-title" ref={heading} tabIndex={-1}>
        {title}
      </h3>
      <div className="history-actions">
        <button className="btn" type="button" disabled={deleting} onClick={onBack}>
          Quay lại danh sách
        </button>
        <button
          ref={deleteButton}
          className="btn history-delete"
          type="button"
          disabled={deleting}
          aria-controls={confirmationId}
          aria-expanded={deletion !== 'idle'}
          onClick={() => setDeletion(deletion === 'idle' ? 'confirm' : 'idle')}
        >
          Xóa cuộc trò chuyện
        </button>
      </div>
      <fieldset id={confirmationId} className="history-confirm" hidden={deletion === 'idle'}>
        <legend>Xóa cuộc trò chuyện này?</legend>
        <p>Bạn sẽ không thể khôi phục các tin nhắn trong cuộc trò chuyện này.</p>
        {deletion === 'error' && <p role="alert">Không thể xóa cuộc trò chuyện.</p>}
        <div className="history-actions">
          <button
            ref={cancelButton}
            className="btn"
            type="button"
            disabled={deleting}
            onClick={() => {
              setDeletion('idle')
              deleteButton.current?.focus()
            }}
          >
            Hủy
          </button>
          <button
            className="btn history-delete"
            type="button"
            aria-disabled={deleting}
            onClick={confirmDelete}
          >
            {deletion === 'error' ? 'Thử xóa lại' : 'Xác nhận xóa'}
          </button>
        </div>
        <p role="status">{deleting && 'Đang xóa cuộc trò chuyện…'}</p>
      </fieldset>
      <ol
        className="history-list history-transcript"
        aria-label="Tin nhắn"
        aria-busy={messages.status === 'loading'}
      >
        {messages.items.map((message) => (
          <li key={message.id} className="history-message" data-role={message.role}>
            <div className="history-byline">
              <strong>{message.role === 'user' ? 'Bạn' : 'Trợ lý'}</strong>
              <time dateTime={message.createdAt}>{formatEventTime(message.createdAt)}</time>
            </div>
            {message.content && <p className="history-content">{message.content}</p>}
            {!!message.events?.length && (
              <div className="event-card-container">
                {message.events.map((event) => (
                  <EventCard key={event.id} event={event} />
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      <PageControls
        subject="tin nhắn"
        status={messages.status}
        hasMore={messages.nextCursor !== null}
        empty={!messages.items.length}
        loadMore={messages.loadMore}
      />
    </section>
  )
}

const fetchConversations: FetchPage<ConversationSummary> = (cursor) =>
  window.api.listConversations(cursor)

export function HistoryPanel({ onDeleted }: { onDeleted: (id: string) => void }): JSX.Element {
  const conversations = usePages(fetchConversations, isSummary)
  const [selected, setSelected] = useState<ConversationSummary | null>(null)
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set())
  const [notice, setNotice] = useState('')
  const listView = useRef<HTMLElement>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const visible = conversations.items.filter((item) => !deletedIds.has(item.id))

  useLayoutEffect(() => {
    if (selected || !opener.current) return
    const firstButton = listView.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')
    const target = opener.current.isConnected ? opener.current : (firstButton ?? listView.current)
    target?.focus()
    opener.current = null
  }, [selected])

  function handleDeleted(id: string): void {
    // Việc xóa vẫn có hiệu lực nếu người dùng đóng bảng khi đang chờ phản hồi.
    if (listView.current) {
      setDeletedIds((previous) => new Set(previous).add(id))
      setSelected(null)
      setNotice('Đã xóa cuộc trò chuyện.')
    }
    onDeleted(id)
  }

  return (
    <div className="history-panel">
      <section
        ref={listView}
        hidden={selected !== null}
        tabIndex={-1}
        aria-label="Danh sách cuộc trò chuyện"
      >
        <p className="sr-only" role="status">
          {notice}
        </p>
        <ul
          className="history-list"
          aria-label="Cuộc trò chuyện"
          aria-busy={conversations.status === 'loading'}
        >
          {visible.map((item) => (
            <li key={item.id}>
              <button
                className="history-row"
                type="button"
                onClick={(event) => {
                  opener.current = event.currentTarget
                  setNotice('')
                  setSelected(item)
                }}
              >
                <span className="history-row-title">{conversationTitle(item)}</span>
                <time dateTime={item.updatedAt}>{formatEventTime(item.updatedAt)}</time>
                {item.lastMessage && <span className="history-preview">{item.lastMessage}</span>}
              </button>
            </li>
          ))}
        </ul>
        <PageControls
          subject="cuộc trò chuyện"
          status={conversations.status}
          hasMore={conversations.nextCursor !== null}
          empty={!visible.length}
          loadMore={conversations.loadMore}
        />
      </section>
      {selected && (
        <ConversationDetail
          key={selected.id}
          conversation={selected}
          onBack={() => setSelected(null)}
          onDeleted={handleDeleted}
        />
      )}
    </div>
  )
}
