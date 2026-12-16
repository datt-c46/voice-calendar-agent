import React, { useEffect, useRef } from 'react'
import type { AgentChoiceDTO } from '../../../shared/backend'
import type { ChatMessage } from '../utils/chatState'
import { questionText } from '../utils/choices'
import { shownKind } from '../utils/messageKind'
import { isWorthCopying } from '../utils/answerText'
import { AnswerText } from './AnswerText'
import { ChoiceList } from './ChoiceList'
import { CopyButton } from './CopyButton'
import { LinkedText } from './LinkedText'
import { EventCard, CalendarEventProps } from './EventCard'
import { MessageHead } from './MessageHead'
import { AnsweredBy } from './ModelBadge'
import { useText } from '../hooks/useText'
import { motionOff } from '../look/look'

interface ChatFeedProps {
  signedIn: boolean
  /** Whether the earlier messages of a conversation that was opened again are there. */
  earlier: 'ready' | 'loading' | 'failed'
  /** Reads them again after that failed. */
  onReload: () => void
  /** A language model answers: it can be asked anything. */
  llm: boolean
  messages: ChatMessage[]
  isProcessing: boolean
  onConfirmAction?: (actionId: string) => void
  onRejectAction?: (actionId: string) => void
  onChoose?: (choices: AgentChoiceDTO[], picked: AgentChoiceDTO[]) => void
  /** Another date and time than the starts a "when?" question offers. */
  onOtherTime?: (text: string) => void
  /** Opens the details of an event shown in an answer. */
  onEditEvent?: (event: CalendarEventProps) => void
}

/** Within this distance (px) of the bottom the feed counts as "showing the newest message". */
const STICK_THRESHOLD = 48

export const ChatFeed: React.FC<ChatFeedProps> = ({
  signedIn,
  earlier,
  onReload,
  llm,
  messages,
  isProcessing,
  onConfirmAction,
  onRejectAction,
  onChoose,
  onOtherTime,
  onEditEvent
}) => {
  const t = useText()
  const empty = llm
    ? { title: t.chat.llmTitle, text: t.chat.llmText }
    : { title: t.chat.emptyTitle, text: t.chat.emptyText }
  const feedRef = useRef<HTMLElement>(null)
  /** The user is at the newest message (not reading older ones): keep it in view when the feed resizes. */
  const stickRef = useRef(true)
  /** Our own smooth scroll to the end is running: its intermediate positions are not the user leaving the end. */
  const autoScrollRef = useRef(false)
  const filledRef = useRef(false)

  // A new message (or the "processing" placeholder): bring it into view, smoothly unless nothing is to move.
  useEffect(() => {
    const el = feedRef.current
    if (!el) return
    // A conversation that is opened again shows its end at once, without running through all of it.
    const opened = !filledRef.current
    filledRef.current = messages.length > 0
    stickRef.current = true
    if (el.scrollHeight - el.scrollTop - el.clientHeight <= 1) return // already there: no scroll events
    if (opened || motionOff()) {
      autoScrollRef.current = false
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
    let [width, height] = [el.clientWidth, el.clientHeight]
    /** While the window is being resized the browser scrolls by itself: that is not the user leaving the end. */
    const resizing = (): boolean => el.clientWidth !== width || el.clientHeight !== height
    const onScroll = (): void => {
      if (!autoScrollRef.current && !resizing()) stickRef.current = atEnd()
    }
    const onScrollEnd = (): void => {
      autoScrollRef.current = false
      if (!resizing()) stickRef.current = atEnd()
    }
    const observer = new ResizeObserver(() => {
      ;[width, height] = [el.clientWidth, el.clientHeight]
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
    <main ref={feedRef} className="chat-feed" aria-label={t.chat.label}>
      {earlier === 'loading' && (
        <p className="chat-earlier" role="status">
          {t.conversations.loadingMessages}
        </p>
      )}
      {earlier === 'failed' && (
        <div className="chat-earlier">
          <p role="alert">{t.conversations.messagesFailed}</p>
          <button className="btn btn-sm" type="button" onClick={onReload}>
            {t.conversations.retry}
          </button>
        </div>
      )}
      {earlier === 'ready' && messages.length === 0 && (
        <section className="chat-empty">
          <span className="voice-mark" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          <h2>{signedIn ? empty.title : t.chat.signedOutTitle}</h2>
          <p>{signedIn ? empty.text : t.chat.signedOutText}</p>
        </section>
      )}
      {/* Mounted with the earlier messages in it: a screen reader reads out only what is added later. */}
      {earlier !== 'loading' && (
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
            const toConfirm = msg.pendingActionId !== undefined && !msg.actionResolved
            const waits = choices ? 'answer' : toConfirm ? 'confirm' : undefined
            const kind = msg.kind && shownKind(msg.kind, waits !== undefined)
            const events = asked ? [] : (msg.events ?? [])
            const around = events.length > 0 ? msg.aroundCards : undefined
            // Events waiting for a decision, and deleted ones, have no details to edit.
            const editable =
              onEditEvent && !toConfirm && msg.intent !== 'DELETE_EVENT' && kind !== 'deleted'
            const wide = choices !== undefined || events.length > 0
            return (
              <div
                key={msg.id}
                className={`chat-message ${msg.sender}${wide ? ' is-wide' : ''}`}
                {...(kind ? { 'data-kind': kind } : {})}
              >
                <span className="sr-only">
                  {msg.sender === 'user' ? t.chat.you : t.chat.assistant}:
                </span>
                <div className="message-box">
                  {msg.intent && kind && (
                    <MessageHead
                      intent={msg.intent}
                      kind={kind}
                      confirmed={msg.confirmed}
                      waits={waits}
                    />
                  )}
                  <div className="message-bubble">
                    {msg.sender === 'user' ? (
                      msg.text
                    ) : (
                      <AnswerText text={shown?.question ?? around?.before ?? msg.text} />
                    )}

                    {choices && (
                      <ChoiceList
                        key={msg.id}
                        choices={choices}
                        multiple={msg.choiceMode === 'multiple'}
                        removes={msg.intent === 'DELETE_EVENT'}
                        disabled={isProcessing}
                        onChoose={(picked) => onChoose?.(choices, picked)}
                        {...(onOtherTime ? { onOtherTime } : {})}
                      />
                    )}
                    {shown?.hint && <p className="choice-hint">{shown.hint}</p>}

                    {events.length > 0 && (
                      <div className="event-card-container">
                        {events.map((evt, idx) => (
                          <EventCard
                            // Not its id, which a change can replace: the focus goes back to the button of the card.
                            key={idx}
                            event={evt}
                            {...(editable && evt.id ? { onEdit: onEditEvent } : {})}
                          />
                        ))}
                      </div>
                    )}
                    {around?.after && (
                      <p className="after-cards">
                        <LinkedText text={around.after} />
                      </p>
                    )}

                    {toConfirm && (
                      <div className="pending-actions">
                        <button
                          className={`pending-btn confirm${msg.intent === 'DELETE_EVENT' ? ' is-danger' : ''}`}
                          disabled={isProcessing}
                          onClick={() => onConfirmAction?.(msg.pendingActionId as string)}
                          type="button"
                        >
                          {t.chat.confirm}
                        </button>
                        <button
                          className="pending-btn reject"
                          disabled={isProcessing}
                          onClick={() => onRejectAction?.(msg.pendingActionId as string)}
                          type="button"
                        >
                          {t.chat.cancel}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <div className="message-foot">
                  <time>{msg.timestamp}</time>
                  {msg.model && <AnsweredBy model={msg.model} />}
                  {kind === 'chat' && isWorthCopying(msg.text) && (
                    <CopyButton text={msg.text} label={t.chat.copy} />
                  )}
                </div>
              </div>
            )
          })}

          {isProcessing && (
            <div className="chat-message assistant">
              <div className="message-box is-pending">
                <div className="message-bubble">
                  <span className="thinking" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  {t.chat.working}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </main>
  )
}
