import React, { useCallback, useEffect, useRef, useState } from 'react'
import type {
  AgentChoiceDTO,
  CalendarEventDTO,
  UpdateEventInput,
  UserSettings
} from '../../shared/backend'
import { describeError, parseIpcError } from '../../shared/errors'
import type { AgentCommandResult, AuthStatusDTO, CalendarStatusDTO } from '../../shared/ipc'
import { AgendaPanel } from './components/AgendaPanel'
import { ChatFeed } from './components/ChatFeed'
import { CommandInput } from './components/CommandInput'
import { CommandSuggestions } from './components/CommandSuggestions'
import { ConversationSidebar } from './components/ConversationSidebar'
import { EventEditor } from './components/EventEditor'
import { Header } from './components/Header'
import { ModelBadge } from './components/ModelBadge'
import { VoiceWorkspace } from './components/VoiceWorkspace'
import { SettingsDialog } from './components/settings/SettingsDialog'
import type { SettingsTab } from './components/settings/TabIcon'
import { Tour } from './tour/Tour'
import { useTour } from './tour/useTour'
import { AgentExecutionResult } from './hooks/useVoiceActivity'
import { defaultTtsService } from './services/tts/ttsService'
import { spokenReply } from './services/tts/responseFormatter'
import { createMockResponseStream } from './services/streaming'
import { soundOf } from './sounds/effects'
import { playSound } from './sounds/player'
import { isSameEvent } from './utils/agenda'
import { afterReading, afterSave, eventSave } from './utils/eventSave'
import { choiceIdsOf, choiceText } from './utils/choices'
import {
  restoredThread,
  sessionEndedNotice,
  withAnswer,
  withChangedEvents,
  type ChatMessage
} from './utils/chatState'
import { readMessages } from './utils/conversations'
import { canChat } from './utils/answeringModel'
import { changesCalendar } from './utils/messageKind'
import { saveLanguage } from './utils/preferences'
import { deviceSettings, saveDeviceSettings } from './utils/deviceSettings'
import { useAgenda } from './hooks/useAgenda'
import { useAnsweringModel } from './hooks/useAnsweringModel'
import { useConversations } from './hooks/useConversations'
import { useConversationTitles } from './hooks/useConversationTitles'
import { useDeviceSettings } from './hooks/useDeviceSettings'
import { useMediaQuery } from './hooks/useMediaQuery'
import { useReminders } from './hooks/useReminders'
import { useTheme, useWindowSettings } from './hooks/useAppearance'
import { useLang, useText } from './hooks/useText'
import { useWakePhrase } from './hooks/useWakePhrase'
import { getLang, isLang, text as texts } from '../../shared/i18n'

function formatCurrentTime(): string {
  return new Intl.DateTimeFormat(texts().locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(new Date())
}

let messageSeq = 0
const nextId = (prefix: string): string => `${prefix}-${Date.now()}-${++messageSeq}`

/**
 * Reads the reply to a typed command or a click aloud through the TTS queue (voice-backend voice, Web Speech as
 * fallback): the backend's short spoken version (`speech`), not the full written message.
 */
function speakReply(response: AgentCommandResult): void {
  if (deviceSettings().speak !== 'always') return
  const text = spokenReply(response)
  if (!text) return
  try {
    const stream = createMockResponseStream(text, { chunkDelayMs: 20 })
    void defaultTtsService.speakStream(stream)
  } catch (ttsErr) {
    console.warn('[App] TTS playback error:', ttsErr)
  }
}

/** From this width on the list of conversations fits beside the chat and the side panel. */
const SIDEBAR_FITS = '(min-width: 1120px)'

/** The conversation on screen. */
interface Thread {
  /** Sent with every command so "có"/"không" answers and follow-ups stay in it; undefined until its first answer. */
  id?: string
  /** Whether the messages it had before are on screen. */
  earlier: 'ready' | 'loading' | 'failed'
}
const NEW_THREAD: Thread = { earlier: 'ready' }

interface SendOptions {
  /** false when the voice pipeline (useVoiceActivity) speaks the answer itself. */
  speak?: boolean
  source?: 'text' | 'voice'
  /** Id(s) of the picked answer buttons of the agent's question. */
  choice?: string | string[]
}

export function App(): React.JSX.Element {
  const t = useText()
  const language = useLang()
  const { theme, toggle: toggleTheme } = useTheme()
  const shortcutActive = useWindowSettings()
  const wake = useWakePhrase()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  /** `messages` as they are on screen, for what runs between two renders. */
  const messagesRef = useRef(messages)
  useEffect(() => {
    messagesRef.current = messages
  }, [messages])
  const [settingsOpen, setSettingsOpen] = useState(false)
  /** The event whose details are open. */
  const [editing, setEditing] = useState<CalendarEventDTO | null>(null)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general')
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const accountRef = useRef<string | null>(null)
  /** Settles once the language of the signed-in account is in use. */
  const languageRef = useRef(Promise.resolve())
  /** Goes up when another conversation comes on screen: what is still awaited then belongs to the one before. */
  const threadVersion = useRef(0)
  /** `thread` as it is now, for what runs between two renders. */
  const threadRef = useRef(NEW_THREAD)
  const [thread, setThread] = useState(NEW_THREAD)
  /** Settles once the earlier messages of the conversation on screen are there, or cannot be had. */
  const earlierRef = useRef(Promise.resolve())
  /** Set while the user's own sign-out runs, so it is not reported as an expired session. */
  const signingOutRef = useRef(false)
  const [auth, setAuth] = useState<AuthStatusDTO | null>(null)
  const [calendar, setCalendar] = useState<CalendarStatusDTO | null>(null)
  const [signingIn, setSigningIn] = useState(false)
  const tour = useTour()
  const [isProcessing, setIsProcessing] = useState(false)
  // Connecting or disconnecting Google puts another calendar behind the same account.
  const agenda = useAgenda(
    auth?.isAuthenticated ? `${auth.userEmail} ${auth.calendarProvider}` : null
  )
  const refreshAgenda = agenda.refresh
  useReminders(agenda.events)
  const conversations = useConversations(auth?.isAuthenticated ? auth.userEmail : null)
  const { refresh: refreshConversations, forget: forgetConversation } = conversations
  const sidebarFits = useMediaQuery(SIDEBAR_FITS)
  const { sidebar, localLlm } = useDeviceSettings()
  /** In a narrow window the list lies over the chat, until something in it is chosen. */
  const [drawerOpen, setDrawerOpen] = useState(false)
  if (drawerOpen && sidebarFits) setDrawerOpen(false)

  const changeThread = useCallback((next: Thread): void => {
    threadRef.current = next
    setThread(next)
  }, [])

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
        earlierRef.current = Promise.resolve()
        changeThread(NEW_THREAD)
        setDrawerOpen(false)
        setSettingsOpen(false)
        setEditing(null)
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
        if (changed) {
          void defaultTtsService.reinitialize()
          // The language saved with the account wins over the one used on this machine before.
          languageRef.current = window.api
            .getUserSettings()
            .then(async (settings) => {
              if (accountRef.current !== account) return
              if (isLang(settings.language)) saveLanguage(settings.language)
              else await window.api.updateUserSettings({ language: getLang() })
            })
            .catch((err) => console.warn('Failed to load settings:', parseIpcError(err).message))
        }
      } else {
        setCalendar(null)
      }
    },
    [refreshCalendar, changeThread]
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

  // These resolve to why the action failed, or to null when it worked or the user changed their mind.
  const runSignIn = async (signIn: () => Promise<AuthStatusDTO>): Promise<string | null> => {
    setSigningIn(true)
    try {
      const res = await signIn()
      applyAuth(res)
      if (res.error)
        return res.error === 'SIGN_IN_CANCELLED' ? null : describeError(res.error, res.errorMessage)
      if (res.isAuthenticated) {
        void languageRef.current.then(() => {
          if (accountRef.current !== res.userEmail) return
          addAssistantMessage(
            res.calendarProvider === 'google'
              ? texts().app.signedInGoogle(res.userEmail ?? '')
              : texts().app.signedInLocal
          )
        })
      }
      return null
    } catch (err) {
      return parseIpcError(err).message
    } finally {
      setSigningIn(false)
    }
  }
  const signInWithGoogle = (): Promise<string | null> =>
    runSignIn(() => window.api.signInWithGoogle())

  const endSession = async (
    end: () => Promise<AuthStatusDTO>,
    notice: string
  ): Promise<string | null> => {
    signingOutRef.current = true
    try {
      defaultTtsService.stop()
      applyAuth(await end())
      addAssistantMessage(notice)
      return null
    } catch (err) {
      const { message } = parseIpcError(err)
      // The session turned out to be over already: what asked for this is gone, so say it in the chat.
      if (accountRef.current === null) addAssistantMessage(message)
      return message
    } finally {
      signingOutRef.current = false
    }
  }
  const signOut = (): Promise<string | null> =>
    endSession(() => window.api.signOut(), t.app.signedOut)

  const disconnectGoogle = async (): Promise<string | null> => {
    const res = await window.api.disconnectGoogle()
    applyAuth(res)
    if (res.error) return describeError(res.error, res.errorMessage)
    addAssistantMessage(t.app.googleDisconnected)
    return null
  }

  /** For the buttons of the header, which have no room for an explanation. */
  const tellFailure = (
    action: Promise<string | null>,
    sentence: (reason: string) => string
  ): void => {
    void action
      .catch((err: unknown) => parseIpcError(err).message)
      .then((reason) => {
        if (reason !== null) addAssistantMessage(sentence(reason))
      })
  }

  const showThread = useCallback(
    (next: Thread): void => {
      threadVersion.current++
      earlierRef.current = Promise.resolve()
      changeThread(next)
      setMessages([])
      setIsProcessing(false)
      defaultTtsService.stop()
    },
    [changeThread]
  )
  const startNewThread = useCallback((): void => showThread(NEW_THREAD), [showThread])
  /** The server has not got this conversation any more (deleted on another device): a new one takes its place. */
  const leaveLostThread = useCallback(
    (id: string): void => {
      forgetConversation(id)
      startNewThread()
      addAssistantMessage(texts().conversations.gone)
    },
    [forgetConversation, startNewThread, addAssistantMessage]
  )

  /** Goes on with an earlier conversation. */
  const openThread = useCallback(
    (id: string): void => {
      showThread({ id, earlier: 'loading' })
      const version = threadVersion.current
      const load = async (): Promise<void> => {
        try {
          const stored = await readMessages(id)
          if (version !== threadVersion.current) return
          setMessages(restoredThread(stored, Date.now()))
          changeThread({ id, earlier: 'ready' })
        } catch (err) {
          if (version !== threadVersion.current) return
          const { code, message } = parseIpcError(err)
          if (code === 'NOT_FOUND') leaveLostThread(id)
          else {
            console.warn('Failed to load the conversation:', message)
            changeThread({ id, earlier: 'failed' })
          }
        }
      }
      earlierRef.current = load()
    },
    [showThread, changeThread, leaveLostThread]
  )

  const handleSettingsSaved = (patch: Partial<UserSettings>): void => {
    if (accountRef.current !== auth?.userEmail) return // saved for an account that has signed out since
    if (isLang(patch.language)) saveLanguage(patch.language)
    if (patch.timeZone) {
      void refreshCalendar()
      void refreshAgenda()
    }
  }

  /** Appends an agent answer, keeps its conversation id and reacts to session/Google errors. */
  const handleAgentResult = useCallback(
    (response: AgentCommandResult, speak: boolean, resolvedActionId?: string): void => {
      if (response.conversationId) {
        changeThread({ ...threadRef.current, id: response.conversationId })
        void refreshConversations()
      }
      const answer = {
        id: nextId('asst'),
        text: response.message,
        timestamp: formatCurrentTime(),
        intent: response.intent,
        success: response.success,
        events: response.events,
        pendingActionId: response.requiresConfirmation ? response.pendingAction?.id : undefined,
        resolvedActionId,
        choices: response.choices,
        choiceMode: response.choiceMode,
        model: response.model
      }
      setMessages((prev) => withAnswer(prev, answer))
      playSound(soundOf(withAnswer(messagesRef.current, answer).at(-1)?.kind))
      if (changesCalendar(response)) void refreshAgenda()

      const code = response.error?.code
      if (code === 'UNAUTHORIZED') {
        void window.api.getAuthStatus().then(applyAuth)
      } else if (code === 'GOOGLE_REAUTH_REQUIRED') {
        void refreshCalendar()
      }
      if (speak) speakReply(response)
    },
    [applyAuth, refreshCalendar, refreshAgenda, refreshConversations, changeThread]
  )

  /** The answer came after another conversation had been opened: it is kept in its own one, but not on screen. */
  const handleLateResult = useCallback(
    (response: AgentCommandResult, account: string | null): void => {
      if (account !== accountRef.current || !response.conversationId) return
      if (changesCalendar(response)) void refreshAgenda()
      void refreshConversations()
      // The user has come back to it meanwhile.
      if (response.conversationId === threadRef.current.id) openThread(response.conversationId)
    },
    [refreshAgenda, refreshConversations, openThread]
  )

  const handleSendCommand = useCallback(
    async (text: string, options: SendOptions = {}): Promise<AgentExecutionResult | undefined> => {
      const { speak = true, source = 'text', choice } = options
      const version = threadVersion.current
      const account = accountRef.current
      setIsProcessing(true)
      await earlierRef.current
      if (version !== threadVersion.current) return
      setMessages((prev) => [
        ...prev,
        { id: nextId('user'), sender: 'user', text, timestamp: formatCurrentTime() }
      ])
      playSound('sent')
      try {
        const conversationId = threadRef.current.id
        const local = deviceSettings()
        const response = await window.api.executeCommand({
          text,
          source,
          language: getLang(),
          ...(conversationId ? { conversationId } : {}),
          ...(choice ? { choice } : {}),
          ...(local.localLlm ? { localModel: local.localModel } : {})
        })
        if (version !== threadVersion.current) {
          handleLateResult(response, account)
          return
        }
        if (conversationId && response.error?.code === 'NOT_FOUND') {
          leaveLostThread(conversationId)
          playSound('problem')
          if (source === 'text' && !choice) setDraft(text) // to be sent again
          return { ...response, message: texts().conversations.gone }
        }
        handleAgentResult(response, speak)
        return response
      } catch (err) {
        if (version !== threadVersion.current) return
        const { code, message } = parseIpcError(err)
        addAssistantMessage(texts().app.sendFailed(message))
        playSound('problem')
        return {
          success: false,
          intent: 'ERROR',
          language: getLang(),
          message,
          error: { code: code ?? 'CLIENT_ERROR' }
        }
      } finally {
        if (version === threadVersion.current) setIsProcessing(false)
      }
    },
    [addAssistantMessage, handleAgentResult, handleLateResult, leaveLostThread]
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
    const account = accountRef.current
    setIsProcessing(true)
    try {
      const response = confirm
        ? await window.api.confirmAction(actionId)
        : await window.api.rejectAction(actionId)
      if (version === threadVersion.current) handleAgentResult(response, true, actionId)
      else handleLateResult(response, account)
    } catch (err) {
      if (version === threadVersion.current) {
        addAssistantMessage(t.app.failed(parseIpcError(err).message))
        playSound('problem')
      }
    } finally {
      if (version === threadVersion.current) setIsProcessing(false)
    }
  }

  /** The side panel is read again all the time: its copy of an event is the newer one. */
  const openEvent = (event: CalendarEventDTO): void => {
    const known = agenda.events ?? []
    const same = known.find((other) => isSameEvent(other, event))
    setEditing(same ?? known.find((other) => other.id === event.id) ?? event)
  }

  const saveEvent = async (event: CalendarEventDTO, patch: UpdateEventInput): Promise<void> => {
    const account = accountRef.current
    const save = eventSave(event, patch, await window.api.updateEvent(event.id, patch))
    if (accountRef.current !== account) return
    playSound('updated')
    setMessages((prev) => withChangedEvents(prev, (shown) => afterSave(shown, save) ?? shown))
    agenda.applySave(save)
    setEditing((open) => (open === event ? null : open))
    const events = await refreshAgenda()
    const now = Date.now()
    setMessages((prev) =>
      withChangedEvents(prev, (shown) => afterReading(shown, save, events, now))
    )
  }

  const signedIn = auth?.isAuthenticated === true
  const model = useAnsweringModel(signedIn ? auth.userEmail : null, settingsOpen)
  const llm = canChat(model)
  useConversationTitles(
    signedIn ? auth.userEmail : null,
    {
      items: conversations.items,
      current: thread.id,
      maker: localLlm ? 'device' : model?.kind === 'cloud' ? 'online' : 'rules',
      busy: isProcessing
    },
    conversations.rename
  )

  useEffect(() => {
    document.documentElement.lang = language
    document.title = t.app.name
    void defaultTtsService.refreshVoices()
  }, [language, t])

  const sidebarOpen = signedIn && (sidebarFits ? sidebar : drawerOpen)
  const toggleSidebar = (): void => {
    if (sidebarFits) saveDeviceSettings({ sidebar: !sidebar })
    else setDrawerOpen(true)
  }
  /** Then the user can say or type right away what comes next. */
  const focusInput = (): void => {
    requestAnimationFrame(() => inputRef.current?.focus()) // what lay over it is gone by then
  }
  const leaveSidebar = (): void => {
    setDrawerOpen(false)
    focusInput()
  }
  // Without the server there is nothing to try: the first tour waits for a start with it.
  const canTour = auth !== null && auth.error !== 'BACKEND_UNREACHABLE'
  const showTour =
    (tour.open === 'asked' || (tour.open === 'first' && canTour)) &&
    !settingsOpen &&
    editing === null

  return (
    <div className={`app-container${sidebarOpen && sidebarFits ? ' has-sidebar' : ''}`}>
      <Header
        auth={auth}
        calendar={calendar}
        signingIn={signingIn}
        onSignInGoogle={() => tellFailure(signInWithGoogle(), t.app.signInFailed)}
        onSignInDev={() =>
          tellFailure(
            runSignIn(() => window.api.signInDev()),
            t.app.signInFailed
          )
        }
        onCancelSignIn={() => void window.api.cancelSignIn()}
        onSignOut={() => tellFailure(signOut(), t.app.signOutFailed)}
        onDisconnectGoogle={() => tellFailure(disconnectGoogle(), t.app.googleDisconnectFailed)}
        theme={theme}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={toggleSidebar}
        onOpenSettings={() => {
          tour.end() // its last step leads there
          setSettingsOpen(true)
        }}
        model={
          model &&
          signedIn && (
            <ModelBadge
              key={`model ${auth.userEmail}`}
              model={model}
              covered={settingsOpen}
              onOpen={() => {
                setSettingsTab('ai')
                setSettingsOpen(true)
              }}
            />
          )
        }
        onToggleTheme={toggleTheme}
      />

      {sidebarOpen && (
        <ConversationSidebar
          key={`conversations ${auth.userEmail}`}
          docked={sidebarFits}
          feed={conversations}
          current={thread.id}
          onNew={() => {
            startNewThread()
            leaveSidebar()
          }}
          onOpen={(id) => {
            if (id !== threadRef.current.id) openThread(id)
            leaveSidebar()
          }}
          onDeleted={(id) => {
            if (id === threadRef.current.id) startNewThread()
          }}
          onClose={() => setDrawerOpen(false)}
        />
      )}

      <ChatFeed
        signedIn={signedIn}
        earlier={thread.earlier}
        onReload={() => thread.id && openThread(thread.id)}
        llm={llm}
        isProcessing={isProcessing}
        messages={messages}
        onConfirmAction={(id) => void handlePendingAction(id, true)}
        onRejectAction={(id) => void handlePendingAction(id, false)}
        onChoose={handleChoose}
        onOtherTime={(text) => void handleSendCommand(text)}
        onEditEvent={openEvent}
      />

      {/* DOM order = Tab order = visual order at every width (see the grid in main.css). */}
      <VoiceWorkspace
        key={auth?.userEmail ?? 'guest'}
        suspended={settingsOpen || editing !== null}
        disabled={!signedIn}
        wake={wake}
        onVoiceCommand={handleVoiceCommand}
        onShortcut={() => {
          if (editing) return false // what was typed there would be lost
          setSettingsOpen(false)
          setDrawerOpen(false)
          return true
        }}
        side={
          <>
            {signedIn && <AgendaPanel feed={agenda} onOpen={openEvent} />}
            <CommandSuggestions
              llm={llm}
              disabled={isProcessing || !signedIn}
              onSelectSuggestion={(text) => {
                setDraft(text)
                inputRef.current?.focus()
              }}
            />
          </>
        }
      >
        {(voice) => (
          <>
            <CommandInput
              text={draft}
              onChange={setDraft}
              inputRef={inputRef}
              disabled={!signedIn}
              llm={llm}
              isProcessing={isProcessing}
              onSendCommand={(text) => void handleSendCommand(text)}
              voice={voice}
            />
            {showTour && (
              <Tour
                signedIn={signedIn}
                signingIn={signingIn}
                draft={draft}
                processing={isProcessing}
                messages={messages}
                voice={voice}
                onDraft={setDraft}
                onEnd={() => {
                  tour.end()
                  focusInput()
                }}
              />
            )}
          </>
        )}
      </VoiceWorkspace>
      {signedIn && editing && (
        <EventEditor
          key={editing.id}
          event={editing}
          onSave={(patch) => saveEvent(editing, patch)}
          onClose={() => setEditing(null)}
        />
      )}
      {signedIn && settingsOpen && (
        <SettingsDialog
          key={`settings ${auth.userEmail}`}
          tab={settingsTab}
          onTabChange={setSettingsTab}
          onClose={() => setSettingsOpen(false)}
          auth={auth}
          calendar={calendar}
          signingIn={signingIn}
          wake={wake}
          shortcutActive={shortcutActive}
          onStartTour={() => {
            setSettingsOpen(false)
            saveDeviceSettings({ folded: [] }) // it points at what is in the cards
            startNewThread() // what is tried out does not go into the conversation on screen
            tour.begin()
          }}
          onSettingsSaved={handleSettingsSaved}
          actions={{
            connectGoogle: signInWithGoogle,
            cancelConnect: () => void window.api.cancelSignIn(),
            disconnectGoogle,
            signOut,
            signOutEverywhere: () =>
              endSession(() => window.api.signOutEverywhere(), t.app.signedOutEverywhere),
            deleteAccount: () => endSession(() => window.api.deleteAccount(), t.app.accountDeleted),
            historyDeleted: () => {
              if (accountRef.current !== auth.userEmail) return
              startNewThread()
              void refreshConversations()
            }
          }}
        />
      )}
    </div>
  )
}

export default App
