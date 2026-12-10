import React, { useCallback, useEffect, useRef, useState } from 'react'
import type { AgentChoiceDTO } from '../../shared/backend'
import { parseIpcError } from '../../shared/errors'
import type { AgentCommandResult, AuthStatusDTO, CalendarStatusDTO } from '../../shared/ipc'
import { ChatFeed, ChatMessage } from './components/ChatFeed'
import { CommandInput } from './components/CommandInput'
import { CommandSuggestions } from './components/CommandSuggestions'
import { Header } from './components/Header'
import { MicrophoneControl } from './components/MicrophoneControl'
import { WorkspaceDialog, type WorkspacePanel } from './components/WorkspaceDialog'
import { HistoryPanel } from './components/HistoryPanel'
import { SettingsPanel } from './components/SettingsPanel'
import { AgentExecutionResult } from './hooks/useVoiceActivity'
import { defaultTtsService } from './services/tts/ttsService'
import { spokenReply } from './services/tts/responseFormatter'
import { createMockResponseStream } from './services/streaming'
import { choiceIdsOf, choiceText } from './utils/choices'
import { sessionEndedNotice, settlePendingActions } from './utils/chatState'

function formatCurrentTime(): string {
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(new Date())
}

let messageSeq = 0
const nextId = (prefix: string): string => `${prefix}-${Date.now()}-${++messageSeq}`

/**
 * Reads the reply aloud through the TTS queue (voice-backend voice, Web Speech as fallback): the backend's short
 * spoken version (`speech`), not the full written message.
 */
function speakReply(response: AgentCommandResult): void {
  const text = spokenReply(response)
  if (!text) return
  try {
    const stream = createMockResponseStream(text, { chunkDelayMs: 20 })
    void defaultTtsService.speakStream(stream)
  } catch (ttsErr) {
    console.warn('[App] TTS playback error:', ttsErr)
  }
}

interface SendOptions {
  /** false when the voice pipeline (useVoiceActivity) speaks the answer itself. */
  speak?: boolean
  source?: 'text' | 'voice'
  /** Id(s) of the picked answer buttons of the agent's question. */
  choice?: string | string[]
}

export function App(): React.JSX.Element {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = window.localStorage.getItem('voice-calendar-theme')
    if (saved === 'dark' || saved === 'light') return saved
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [panel, setPanel] = useState<WorkspacePanel | null>(null)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const accountRef = useRef<string | null>(null)
  const threadVersion = useRef(0)
  /** Set while the user's own sign-out runs, so it is not reported as an expired session. */
  const signingOutRef = useRef(false)
  const [auth, setAuth] = useState<AuthStatusDTO | null>(null)
  const [calendar, setCalendar] = useState<CalendarStatusDTO | null>(null)
  const [signingIn, setSigningIn] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  /** Sent with every command so "có"/"không" answers and follow-ups stay in the same backend conversation. */
  const conversationIdRef = useRef<string | undefined>(undefined)

  const addAssistantMessage = useCallback((text: string): void => {
    setMessages((prev) => [
      ...prev,
      { id: nextId('asst'), sender: 'assistant', text, timestamp: formatCurrentTime() }
    ])
  }, [])

  const refreshCalendar = useCallback(async (): Promise<void> => {
    const account = accountRef.current
    try {
      const status = await window.api.getCalendarStatus()
      if (accountRef.current === account) setCalendar(status)
    } catch (err) {
      console.warn('Failed to load calendar status:', parseIpcError(err).message)
      if (accountRef.current === account) setCalendar(null)
    }
  }, [])

  const applyAuth = useCallback(
    (status: AuthStatusDTO): void => {
      setAuth(status)
      const account = status.isAuthenticated ? status.userEmail : null
      const changed = accountRef.current !== account
      if (changed) {
        const notice = sessionEndedNotice(
          accountRef.current,
          status.isAuthenticated,
          signingOutRef.current
        )
        accountRef.current = account
        threadVersion.current++
        conversationIdRef.current = undefined
        setPanel(null)
        setDraft('')
        setMessages(
          notice
            ? [
                {
                  id: nextId('asst'),
                  sender: 'assistant',
                  text: notice,
                  timestamp: formatCurrentTime()
                }
              ]
            : []
        )
        setCalendar(null)
        setIsProcessing(false)
      }
      if (status.isAuthenticated) {
        void refreshCalendar()
        // TTS fell back to Web Speech while signed out: switch to the server voice now.
        if (changed) void defaultTtsService.reinitialize()
      } else {
        setCalendar(null)
        conversationIdRef.current = undefined
      }
    },
    [refreshCalendar]
  )

  useEffect(() => {
    let cancelled = false
    window.api
      .getAuthStatus()
      .then((status) => {
        if (!cancelled) applyAuth(status)
      })
      .catch((err) => console.error('Failed to load auth status:', parseIpcError(err).message))
    // Sign-in / sign-out / session expiry pushed by the main process.
    const unsubscribe = window.api.onAuthChanged((status) => applyAuth(status))
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [applyAuth])

  const runSignIn = async (signIn: () => Promise<AuthStatusDTO>): Promise<void> => {
    setSigningIn(true)
    try {
      const res = await signIn()
      applyAuth(res)
      if (res.error) {
        if (res.error !== 'SIGN_IN_CANCELLED')
          addAssistantMessage(`Chưa thể đăng nhập: ${res.errorMessage}`)
      } else if (res.isAuthenticated) {
        addAssistantMessage(
          res.calendarProvider === 'google'
            ? `Đã đăng nhập ${res.userEmail ?? ''}. Các lệnh sẽ thao tác trực tiếp trên Google Calendar.`
            : 'Đã đăng nhập. Bạn đang dùng lịch nội bộ.'
        )
      }
    } catch (err) {
      addAssistantMessage(`Lỗi đăng nhập: ${parseIpcError(err).message}`)
    } finally {
      setSigningIn(false)
    }
  }

  const handleSignOut = async (): Promise<void> => {
    signingOutRef.current = true
    try {
      defaultTtsService.stop()
      applyAuth(await window.api.signOut())
      addAssistantMessage('Đã đăng xuất.')
    } catch (err) {
      addAssistantMessage(`Đăng xuất thất bại: ${parseIpcError(err).message}`)
    } finally {
      signingOutRef.current = false
    }
  }

  const handleDisconnectGoogle = async (): Promise<void> => {
    const res = await window.api.disconnectGoogle()
    applyAuth(res)
    addAssistantMessage(
      res.error
        ? `Không ngắt được Google: ${res.errorMessage}`
        : 'Đã ngắt kết nối Google. Bạn đang dùng lịch nội bộ.'
    )
  }

  /** Appends an agent answer, keeps its conversation id and reacts to session/Google errors. */
  const handleAgentResult = useCallback(
    (response: AgentCommandResult, speak: boolean, resolvedActionId?: string): void => {
      if (response.conversationId) conversationIdRef.current = response.conversationId
      const pendingActionId =
        response.requiresConfirmation && response.pendingAction
          ? response.pendingAction.id
          : undefined
      const asksChoice = response.choices !== undefined && response.choices.length > 0
      const opensQuestion = pendingActionId !== undefined || asksChoice

      setMessages((prev) => [
        ...settlePendingActions(prev, { intent: response.intent, opensQuestion, resolvedActionId }),
        {
          id: nextId('asst'),
          sender: 'assistant',
          text: response.message,
          intent: response.intent,
          timestamp: formatCurrentTime(),
          ...(response.events ? { events: response.events } : {}),
          ...(pendingActionId ? { pendingActionId } : {}),
          ...(asksChoice
            ? { choices: response.choices, choiceMode: response.choiceMode ?? 'single' }
            : {})
        }
      ])

      const code = response.error?.code
      if (code === 'UNAUTHORIZED') {
        void window.api.getAuthStatus().then(applyAuth)
      } else if (code === 'GOOGLE_REAUTH_REQUIRED') {
        void refreshCalendar()
      }
      if (speak) speakReply(response)
    },
    [applyAuth, refreshCalendar]
  )

  const handleSendCommand = useCallback(
    async (text: string, options: SendOptions = {}): Promise<AgentExecutionResult | undefined> => {
      const { speak = true, source = 'text', choice } = options
      const version = threadVersion.current
      setMessages((prev) => [
        ...prev,
        { id: nextId('user'), sender: 'user', text, timestamp: formatCurrentTime() }
      ])
      setIsProcessing(true)
      try {
        const conversationId = conversationIdRef.current
        const response = await window.api.executeCommand({
          text,
          source,
          ...(conversationId ? { conversationId } : {}),
          ...(choice ? { choice } : {})
        })
        if (version !== threadVersion.current) return
        handleAgentResult(response, speak)
        return response
      } catch (err) {
        if (version !== threadVersion.current) return
        const { code, message } = parseIpcError(err)
        addAssistantMessage(`Đã xảy ra lỗi khi gửi yêu cầu: ${message}`)
        return {
          success: false,
          intent: 'ERROR',
          language: 'vi',
          message,
          error: { code: code ?? 'CLIENT_ERROR' }
        }
      } finally {
        if (version === threadVersion.current) setIsProcessing(false)
      }
    },
    [addAssistantMessage, handleAgentResult]
  )

  const accountEmail = auth?.userEmail
  const handleVoiceCommand = useCallback(
    // useVoiceActivity speaks the answer itself: do not synthesize it twice.
    async (text: string) => {
      if (!accountEmail || accountEmail !== accountRef.current) return
      return handleSendCommand(text, { speak: false, source: 'voice' })
    },
    [accountEmail, handleSendCommand]
  )

  /** A click on the answer button(s) of the agent's "which event?" question. */
  const handleChoose = (choices: AgentChoiceDTO[], picked: AgentChoiceDTO[]): void => {
    if (picked.length === 0) return
    void handleSendCommand(choiceText(choices, picked), { choice: choiceIdsOf(picked) })
  }

  const handlePendingAction = async (actionId: string, confirm: boolean): Promise<void> => {
    const version = threadVersion.current
    setIsProcessing(true)
    try {
      const response = confirm
        ? await window.api.confirmAction(actionId)
        : await window.api.rejectAction(actionId)
      if (version === threadVersion.current) handleAgentResult(response, true, actionId)
    } catch (err) {
      if (version === threadVersion.current)
        addAssistantMessage(`Đã xảy ra lỗi: ${parseIpcError(err).message}`)
    } finally {
      if (version === threadVersion.current) setIsProcessing(false)
    }
  }

  const signedIn = auth?.isAuthenticated === true

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.localStorage.setItem('voice-calendar-theme', theme)
  }, [theme])

  return (
    <div className="app-container">
      <Header
        auth={auth}
        calendar={calendar}
        signingIn={signingIn}
        onSignInGoogle={() => void runSignIn(() => window.api.signInWithGoogle())}
        onSignInDev={() => void runSignIn(() => window.api.signInDev())}
        onCancelSignIn={() => void window.api.cancelSignIn()}
        onSignOut={() => void handleSignOut()}
        onDisconnectGoogle={() => void handleDisconnectGoogle()}
        theme={theme}
        onOpenPanel={setPanel}
        onToggleTheme={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
      />

      <ChatFeed
        signedIn={signedIn}
        isProcessing={isProcessing}
        messages={messages}
        onConfirmAction={(id) => void handlePendingAction(id, true)}
        onRejectAction={(id) => void handlePendingAction(id, false)}
        onChoose={handleChoose}
      />

      {/* DOM order = Tab order = visual order at every width (see the grid in main.css). */}
      <MicrophoneControl
        key={auth?.userEmail ?? 'guest'}
        suspended={panel !== null}
        disabled={!signedIn}
        onVoiceCommand={handleVoiceCommand}
      />

      <CommandSuggestions
        disabled={isProcessing || !signedIn}
        onSelectSuggestion={(text) => {
          setDraft(text)
          inputRef.current?.focus()
        }}
      />

      <CommandInput
        text={draft}
        onChange={setDraft}
        inputRef={inputRef}
        disabled={!signedIn}
        isProcessing={isProcessing}
        onSendCommand={(text) => void handleSendCommand(text)}
      />
      {signedIn && panel && (
        <WorkspaceDialog
          key={auth?.userEmail}
          title={panel === 'history' ? 'Lịch sử hội thoại' : 'Cài đặt'}
          onClose={() => setPanel(null)}
        >
          {panel === 'history' ? (
            <HistoryPanel
              onDeleted={(id) => {
                if (accountRef.current === auth?.userEmail && conversationIdRef.current === id) {
                  threadVersion.current++
                  conversationIdRef.current = undefined
                  setMessages([])
                  setIsProcessing(false)
                  defaultTtsService.stop()
                }
              }}
            />
          ) : (
            <SettingsPanel onSaved={() => void refreshCalendar()} />
          )}
        </WorkspaceDialog>
      )}
    </div>
  )
}

export default App
