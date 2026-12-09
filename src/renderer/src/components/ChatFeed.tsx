import React, { useEffect, useRef } from 'react'
import type { AgentChoiceDTO } from '../../../shared/backend'
import { questionText } from '../utils/choices'
import { intentLabel } from '../utils/intentLabel'
import { ChoiceList } from './ChoiceList'
import { EventCard, CalendarEventProps } from './EventCard'

export interface ChatMessage {
  id: string
  sender: 'user' | 'assistant'
  text: string
  intent?: string
  timestamp: string
  events?: CalendarEventProps[]
  /** Delete/update waiting for confirmation (backend pendingAction.id). */
  pendingActionId?: string
  /** The pending action was confirmed, rejected or answered by voice/text. */
  actionResolved?: boolean
  /** Answer buttons of a "which event?" question; clickable only while it is the latest message. */
  choices?: AgentChoiceDTO[]
  /** `multiple`: several events can be picked at once (delete questions). */
  choiceMode?: 'single' | 'multiple'
}

interface ChatFeedProps {
  signedIn: boolean
  messages: ChatMessage[]
  isProcessing: boolean
  onConfirmAction?: (actionId: string) => void
  onRejectAction?: (actionId: string) => void
  onChoose?: (choices: AgentChoiceDTO[], picked: AgentChoiceDTO[]) => void
}

/** Within this distance (px) of the bottom the feed counts as "showing the newest message". */
const STICK_THRESHOLD = 48

export const ChatFeed: React.FC<ChatFeedProps> = ({
  signedIn,
  messages,
  isProcessing,
  onConfirmAction,
  onRejectAction,
  onChoose
}) => {
  const feedRef = useRef<HTMLElement>(null)
  /** The user is at the newest message (not reading older ones): keep it in view when the feed resizes. */
  const stickRef = useRef(true)
  /** Our own smooth scroll to the end is running: its intermediate positions are not the user leaving the end. */
  const autoScrollRef = useRef(false)

  // A new message (or the "processing" placeholder): bring it into view, smoothly unless reduced motion is asked.
  useEffect(() => {
    const el = feedRef.current
    if (!el) return
    stickRef.current = true
    if (el.scrollHeight - el.scrollTop - el.clientHeight <= 1) return // already there: no scroll events
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.scrollTop = el.scrollHeight
      return
    }
    autoScrollRef.current = true
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [messages, isProcessing])

  // The window shrinks or the dock grows (details, warnings): stay on the newest message if the user was there.
  useEffect(() => {
    const el = feedRef.current
    if (!el) return
    const atEnd = (): boolean => el.scrollHeight - el.scrollTop - el.clientHeight < STICK_THRESHOLD
    const onScroll = (): void => {
      if (!autoScrollRef.current) stickRef.current = atEnd()
    }
    const onScrollEnd = (): void => {
      autoScrollRef.current = false
      stickRef.current = atEnd()
    }
    const observer = new ResizeObserver(() => {
      if (stickRef.current) el.scrollTop = el.scrollHeight
    })
    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('scrollend', onScrollEnd)
    observer.observe(el)
    return () => {
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('scrollend', onScrollEnd)
      observer.disconnect()
    }
  }, [])

  return (
    <main ref={feedRef} className="chat-feed" aria-label="Hội thoại">
      {messages.length === 0 && (
        <section className="chat-empty">
          <span className="voice-mark" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          <h2>{signedIn ? 'Bạn muốn lên lịch gì?' : 'Bắt đầu với lịch của bạn'}</h2>
          <p>
            {signedIn
              ? 'Nói hoặc gõ một câu, chẳng hạn “Ngày mai tôi có lịch gì?”'
              : 'Đăng nhập để xem lịch, đặt cuộc hẹn hoặc tìm thời gian rảnh bằng giọng nói.'}
          </p>
        </section>
      )}
      <div className="chat-log" role="log" aria-live="polite">
        {messages.map((msg, index) => {
          // Only the newest question can still be answered: the backend forgets older ones.
          const choices =
            index === messages.length - 1 && msg.choices && msg.choices.length > 0
              ? msg.choices
              : undefined
          // The buttons replace the numbered list and the event cards of the question.
          const shown = choices ? questionText(msg.text) : undefined
          const asked = msg.choices !== undefined && msg.choices.length > 0
          return (
            <div key={msg.id} className={`chat-message ${msg.sender}`}>
              <span className="sr-only">{msg.sender === 'user' ? 'Bạn:' : 'Trợ lý:'}</span>
              <div className="message-bubble">
                {shown ? shown.question : msg.text}

                {choices && (
                  <ChoiceList
                    key={msg.id}
                    choices={choices}
                    multiple={msg.choiceMode === 'multiple'}
                    verb={msg.intent === 'DELETE_EVENT' ? 'Xóa' : 'Chọn'}
                    disabled={isProcessing}
                    onChoose={(picked) => onChoose?.(choices, picked)}
                  />
                )}
                {shown?.hint && <p className="choice-hint">{shown.hint}</p>}

                {!asked && msg.events && msg.events.length > 0 && (
                  <div className="event-card-container">
                    {msg.events.map((evt, idx) => (
                      <EventCard key={evt.id || `evt-${idx}`} event={evt} />
                    ))}
                  </div>
                )}

                {msg.pendingActionId && !msg.actionResolved && (
                  <div className="pending-actions">
                    <button
                      className="pending-btn confirm"
                      disabled={isProcessing}
                      onClick={() => onConfirmAction?.(msg.pendingActionId as string)}
                      type="button"
                    >
                      Xác nhận
                    </button>
                    <button
                      className="pending-btn reject"
                      disabled={isProcessing}
                      onClick={() => onRejectAction?.(msg.pendingActionId as string)}
                      type="button"
                    >
                      Hủy
                    </button>
                  </div>
                )}
              </div>

              <div className="message-meta">
                {msg.intent && (
                  <>
                    <span className="intent-tag" data-intent={msg.intent}>
                      {intentLabel(msg.intent)}
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>{msg.timestamp}</span>
              </div>
            </div>
          )
        })}

        {isProcessing && (
          <div className="chat-message assistant">
            <div className="message-bubble is-pending">Đang phân tích và xử lý lịch trình…</div>
          </div>
        )}
      </div>
    </main>
  )
}
