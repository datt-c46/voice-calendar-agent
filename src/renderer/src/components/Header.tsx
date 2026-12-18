import React, { type ReactNode } from 'react'
import type { AuthStatusDTO, CalendarStatusDTO } from '../../../shared/ipc'
import { describeError } from '../../../shared/errors'
import { useText } from '../hooks/useText'
import { ChatIcon, QuestionIcon } from './icons'

export interface HeaderProps {
  /** null while the first status is loading. */
  auth: AuthStatusDTO | null
  calendar: CalendarStatusDTO | null
  signingIn: boolean
  onSignInGoogle: () => void
  onSignInDev: () => void
  onCancelSignIn: () => void
  onSignOut: () => void
  onDisconnectGoogle: () => void
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  onOpenSettings: () => void
  /** Opens the panel with the list of conversations. */
  onOpenConversations: () => void
  /** Opens Help, with its guides. */
  onOpenHelp: () => void
  /** Which language model answers. */
  model?: ReactNode
}

export const Header: React.FC<HeaderProps> = ({
  auth,
  calendar,
  signingIn,
  onSignInGoogle,
  onSignInDev,
  onCancelSignIn,
  onSignOut,
  onDisconnectGoogle,
  theme,
  onToggleTheme,
  onOpenSettings,
  onOpenConversations,
  onOpenHelp,
  model
}) => {
  const t = useText()
  const signedIn = auth?.isAuthenticated === true
  const unreachable = auth?.error === 'BACKEND_UNREACHABLE'
  const mode = calendar?.mode ?? auth?.calendarProvider ?? null
  const googleAvailable = auth?.isConfigured !== false
  // One always-present live region, so screen readers announce connection / sign-in changes.
  const announcement = unreachable
    ? t.header.unreachable
    : signingIn
      ? t.header.signingIn
      : auth === null
        ? t.header.connecting
        : ''

  return (
    <header className="app-header">
      <div className="header-start">
        {/* The URL line is hidden on narrow windows; the tooltip keeps it reachable. */}
        <div
          className="brand"
          title={auth?.backendUrl ? t.header.server(auth.backendUrl) : undefined}
        >
          <h1 className="brand-title">{t.app.name}</h1>
          <div className="brand-subtitle">
            {new Intl.DateTimeFormat(t.locale, {
              dateStyle: 'full',
              timeZone: calendar?.timeZone
            }).format(new Date())}
          </div>
        </div>
      </div>

      <nav className="workspace-nav" aria-label={t.header.tools}>
        {model}
        {signedIn && (
          <button
            type="button"
            className="nav-action settings-open"
            aria-haspopup="dialog"
            onClick={onOpenSettings}
          >
            {t.header.settings}
          </button>
        )}
        <button
          className="theme-toggle"
          onClick={onToggleTheme}
          type="button"
          aria-label={theme === 'dark' ? t.header.toLight : t.header.toDark}
          title={theme === 'dark' ? t.header.lightTheme : t.header.darkTheme}
        >
          <span className="theme-toggle-icon" aria-hidden="true">
            {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
          </span>
          <span>{theme === 'dark' ? t.header.light : t.header.dark}</span>
        </button>
        {/* A narrow window shows only the icons of these two. */}
        <button
          type="button"
          className="nav-action help-open"
          aria-haspopup="dialog"
          aria-label={t.header.help}
          title={t.header.help}
          onClick={onOpenHelp}
        >
          <QuestionIcon size={18} />
          <span className="nav-action-label">{t.header.help}</span>
        </button>
        {/* At the top right. */}
        {signedIn && (
          <button
            type="button"
            className="nav-action conversations-toggle"
            aria-haspopup="dialog"
            aria-label={t.header.conversations}
            title={t.header.conversations}
            onClick={onOpenConversations}
          >
            <ChatIcon size={18} />
            <span className="conversations-toggle-label">{t.header.conversationsShort}</span>
          </button>
        )}
      </nav>
      <div className="header-status">
        {auth === null && (
          <span className="status-item is-pending">
            <span className="status-dot" aria-hidden="true"></span>
            {t.header.connecting}…
          </span>
        )}

        {unreachable && (
          <span
            className="status-item is-error"
            title={describeError(auth?.error, auth?.errorMessage)}
          >
            <span className="status-dot" aria-hidden="true"></span>
            {t.header.unreachable}
          </span>
        )}

        {signingIn && (
          <span className="status-item is-pending">
            <span className="status-dot" aria-hidden="true"></span>
            <span className="status-text">{t.header.signingIn}…</span>
            <button className="link-btn" onClick={onCancelSignIn} type="button">
              {t.header.cancel}
            </button>
          </span>
        )}

        {auth !== null && !signedIn && !signingIn && (
          <span className="status-item sign-in-actions">
            <button
              className="btn btn-primary btn-sm"
              onClick={onSignInGoogle}
              type="button"
              title={t.header.signInGoogleHint}
            >
              {t.header.signInGoogle}
            </button>
            {auth.devLoginAvailable && (
              <button
                className="link-btn"
                onClick={onSignInDev}
                type="button"
                title={t.header.signInDevHint}
              >
                {t.header.signInDev}
              </button>
            )}
          </span>
        )}

        {signedIn && (
          <span className="status-item account is-ok">
            <span className="status-dot" aria-hidden="true"></span>
            <span className="user-email" title={auth.userEmail ?? undefined}>
              {auth.userEmail ?? t.header.signedIn}
            </span>
            <button
              className="link-btn"
              onClick={onSignOut}
              title={t.header.signOutHint}
              type="button"
            >
              {t.header.signOut}
            </button>
          </span>
        )}

        {signedIn && mode && (
          <span className={`status-item calendar${calendar?.reauthRequired ? ' is-warn' : ''}`}>
            <span className="status-label">
              {mode === 'google' ? t.header.googleCalendar : t.header.localCalendar}
            </span>
            {calendar?.reauthRequired && (
              <button
                className="link-btn"
                onClick={onSignInGoogle}
                title={t.header.reconnectGoogleHint}
                type="button"
              >
                {t.header.reconnectGoogle}
              </button>
            )}
            {mode === 'google' && !calendar?.reauthRequired && (
              <button
                className="link-btn"
                onClick={onDisconnectGoogle}
                title={t.header.disconnectGoogleHint}
                type="button"
              >
                {t.header.disconnectGoogle}
              </button>
            )}
            {mode === 'local' && googleAvailable && !signingIn && (
              <button
                className="link-btn"
                onClick={onSignInGoogle}
                title={t.header.connectGoogleHint}
                type="button"
              >
                {t.header.connectGoogle}
              </button>
            )}
          </span>
        )}

        {calendar?.timeZone && (
          <span className="status-item timezone" title={t.header.timeZone}>
            {calendar.timeZone}
          </span>
        )}
      </div>

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
    </header>
  )
}

const SunIcon: React.FC = () => (
  <svg viewBox="0 0 16 16" width="15" height="15" focusable="false">
    <circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.3" />
    <path
      d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
  </svg>
)

const MoonIcon: React.FC = () => (
  <svg viewBox="0 0 16 16" width="15" height="15" focusable="false">
    <path
      d="M12.8 10.6A5.5 5.5 0 0 1 5.4 3.2 5.8 5.8 0 1 0 12.8 10.6Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
  </svg>
)
