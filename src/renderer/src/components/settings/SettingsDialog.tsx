import { Activity, useEffect, useId, useState, type KeyboardEvent } from 'react'
import type { UserSettings } from '../../../../shared/backend'
import type { AppInfoDTO, AuthStatusDTO, CalendarStatusDTO } from '../../../../shared/ipc'
import { useAccountSettings } from '../../hooks/useAccountSettings'
import { useLlmKeys } from '../../hooks/useLlmKeys'
import { useLoad } from '../../hooks/useLoad'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { useText } from '../../hooks/useText'
import type { WakePhrase } from '../../hooks/useWakePhrase'
import { smoothly } from '../../look/look'
import { defaultTtsService } from '../../services/tts/ttsService'
import { keyOf } from '../../utils/llmKeys'
import { isGeminiVoice, readVoices } from '../../utils/voices'
import { WorkspaceDialog } from '../WorkspaceDialog'
import { AboutTab } from './AboutTab'
import type { AccountActions } from './accountActions'
import { AccountTab } from './AccountTab'
import { AiTab } from './AiTab'
import { AppearanceTab } from './AppearanceTab'
import { CalendarTab } from './CalendarTab'
import { Button } from './controls'
import { FeedbackTab } from './FeedbackTab'
import { GeneralTab } from './GeneralTab'
import { MicrophoneTab } from './MicrophoneTab'
import { SpeechTab } from './SpeechTab'
import { TabIcon, type SettingsTab } from './TabIcon'
import './settings.css'

const TABS: readonly SettingsTab[] = [
  'general',
  'appearance',
  'speech',
  'microphone',
  'ai',
  'calendar',
  'account',
  'feedback',
  'about'
]
const NEXT_TAB: Partial<Record<string, number>> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1
}

const SELECTED_TAB = '.settings-tab[aria-selected="true"]'

const readAppInfo = (): Promise<AppInfoDTO> => window.api.getAppInfo()

interface SettingsDialogProps {
  tab: SettingsTab
  onTabChange: (tab: SettingsTab) => void
  onClose: () => void
  auth: AuthStatusDTO
  calendar: CalendarStatusDTO | null
  signingIn: boolean
  wake: WakePhrase
  shortcutActive: boolean
  actions: AccountActions
  /** Shows the user around again. */
  onStartTour: () => void
  /** Runs for every account setting the server has taken. */
  onSettingsSaved: (patch: Partial<UserSettings>) => void
  /** Opened to choose a model: the AI tab shows its guide to one, also when there is a model already. */
  aiGuide?: boolean
  /** Opened by a guide of Help: the row of the tab to show first (`data-spot` of a settings row). */
  spot?: string
}

export function SettingsDialog({
  tab,
  onTabChange,
  onClose,
  auth,
  calendar,
  signingIn,
  wake,
  shortcutActive,
  actions,
  onStartTour,
  onSettingsSaved,
  aiGuide = false,
  spot
}: SettingsDialogProps): React.JSX.Element {
  const { app, settings: t } = useText()
  const { account, status, retry } = useAccountSettings(onSettingsSaved)
  const { state: voices, retry: reloadVoices } = useLoad(readVoices)
  // Here, as the tabs stay as they were while hidden: a copy of its own in one of them would not hear of changes.
  const keys = useLlmKeys()
  const hasGeminiKey = keys.status ? keyOf(keys.status, 'gemini')?.configured === true : null
  const { state: appInfo } = useLoad(readAppInfo)
  const info = appInfo.status === 'ready' ? appInfo.value : null
  const windowControls = info?.windowControls === true
  const narrow = useMediaQuery('(max-width: 639px)')
  // A tab keeps what was typed in it, and the result of what it is doing, while another one is shown.
  const [opened, setOpened] = useState<ReadonlySet<SettingsTab>>(() => new Set([tab]))
  const id = useId()
  const tabId = (name: SettingsTab): string => `${id}-tab-${name}`
  const panelId = (name: SettingsTab): string => `${id}-panel-${name}`

  useEffect(() => {
    document.querySelector<HTMLElement>(SELECTED_TAB)?.focus()
  }, [])

  // A guide of Help brings its row into view and makes it blink. Rows of the account's settings come once those are
  // loaded: it waits for them a few seconds.
  useEffect(() => {
    if (!spot) return undefined
    let frame = 0
    let row: Element | null = null
    const until = performance.now() + 4000
    const find = (): void => {
      row = document.querySelector(`.settings-panels [data-spot="${spot}"]`) // each name is on one tab only
      if (row) {
        row.scrollIntoView({ block: 'center', behavior: smoothly() })
        row.classList.add('is-spotted')
      } else if (performance.now() < until) frame = requestAnimationFrame(find)
    }
    frame = requestAnimationFrame(find)
    return () => {
      cancelAnimationFrame(frame)
      row?.classList.remove('is-spotted')
    }
  }, [spot])

  // In a narrow window the tabs are a strip that scrolls: never leave the chosen one half hidden.
  useEffect(() => {
    document.querySelector(SELECTED_TAB)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [tab])

  function show(next: SettingsTab): void {
    setOpened((previous) => new Set(previous).add(next))
    onTabChange(next)
  }

  /** Another tab, asked for from inside one: the keyboard goes along with it. */
  function openTab(next: SettingsTab): void {
    show(next)
    document.getElementById(tabId(next))?.focus()
  }

  function onKeyDown(event: KeyboardEvent): void {
    const step = NEXT_TAB[event.key]
    let index: number
    if (step) index = (TABS.indexOf(tab) + step + TABS.length) % TABS.length
    else if (event.key === 'Home') index = 0
    else if (event.key === 'End') index = TABS.length - 1
    else return
    event.preventDefault()
    show(TABS[index])
    document.getElementById(tabId(TABS[index]))?.focus()
  }

  /**
   * Gemini's voices come and go with its key. A saved key changes no voice: Gemini reads only once it is chosen in the
   * Sound tab. Without the key a chosen Gemini voice gives way to Piper.
   */
  function geminiKeyChanged(saved: boolean): void {
    reloadVoices()
    void defaultTtsService.reinitialize()
    if (!saved && account?.value.ttsVoiceId && isGeminiVoice(account.value.ttsVoiceId))
      void account.save({ ttsVoiceId: null })
  }

  const panels: Record<SettingsTab, () => React.JSX.Element> = {
    general: () => (
      <GeneralTab
        account={account}
        voices={voices.status === 'ready' ? voices.value : null}
        windowControls={windowControls}
        onStartTour={onStartTour}
      />
    ),
    appearance: () => <AppearanceTab />,
    speech: () => (
      <SpeechTab
        account={account}
        voices={voices}
        hasGeminiKey={hasGeminiKey}
        onReloadVoices={reloadVoices}
        onOpenTab={openTab}
      />
    ),
    microphone: () => (
      <MicrophoneTab wake={wake} windowControls={windowControls} shortcutActive={shortcutActive} />
    ),
    ai: () => <AiTab keys={keys} onGeminiKey={geminiKeyChanged} guide={aiGuide} />,
    calendar: () => (
      <CalendarTab
        account={account}
        auth={auth}
        calendar={calendar}
        signingIn={signingIn}
        actions={actions}
      />
    ),
    account: () => <AccountTab auth={auth} actions={actions} />,
    feedback: () => <FeedbackTab account={auth.userEmail ?? ''} />,
    about: () => <AboutTab info={info} wake={wake} />
  }

  return (
    <WorkspaceDialog
      title={app.settings}
      wide
      status={account?.saving ? t.saving : account?.saved ? t.saved : ''}
      onClose={onClose}
    >
      <div className="settings">
        <div
          className="settings-tabs"
          role="tablist"
          aria-label={t.tabList}
          aria-orientation={narrow ? 'horizontal' : 'vertical'}
          onKeyDown={onKeyDown}
        >
          {TABS.map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              id={tabId(name)}
              className="settings-tab"
              aria-selected={name === tab}
              aria-controls={name === tab ? panelId(name) : undefined}
              tabIndex={name === tab ? 0 : -1}
              onClick={() => show(name)}
            >
              <TabIcon tab={name} />
              {t.tabs[name]}
            </button>
          ))}
        </div>
        <div className="settings-panels" data-tab={tab}>
          {status === 'error' && (
            <div className="notice notice-warn settings-notice" role="alert">
              <p>{t.loadFailed}</p>
              <Button onClick={retry}>{t.reload}</Button>
            </div>
          )}
          {TABS.filter((name) => opened.has(name)).map((name) => (
            <Activity key={name} mode={name === tab ? 'visible' : 'hidden'}>
              <div
                className="settings-panel"
                role="tabpanel"
                id={panelId(name)}
                aria-labelledby={tabId(name)}
              >
                <h3>{t.tabs[name]}</h3>
                {panels[name]()}
              </div>
            </Activity>
          ))}
        </div>
      </div>
    </WorkspaceDialog>
  )
}
