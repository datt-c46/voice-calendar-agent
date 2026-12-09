import React from 'react'
import type { AuthStatusDTO, CalendarStatusDTO } from '../../../shared/ipc'
import type { WorkspacePanel } from './WorkspaceDialog'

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
  onOpenPanel: (panel: WorkspacePanel) => void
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
  onOpenPanel
}) => {
  const signedIn = auth?.isAuthenticated === true
  const unreachable = auth?.error === 'BACKEND_UNREACHABLE'
  const mode = calendar?.mode ?? auth?.calendarProvider ?? null
  const googleAvailable = auth?.isConfigured !== false
  // One always-present live region, so screen readers announce connection / sign-in changes.
  const announcement = unreachable
    ? 'Không kết nối được máy chủ'
    : signingIn
      ? 'Đang đăng nhập trên trình duyệt'
      : auth === null
        ? 'Đang kết nối máy chủ'
        : ''

  return (
    <header className="app-header">
      {/* The URL line is hidden on narrow windows; the tooltip keeps it reachable. */}
      <div className="brand" title={auth?.backendUrl ? `Máy chủ: ${auth.backendUrl}` : undefined}>
        <h1 className="brand-title">Trợ lý Lịch nói</h1>
        <div className="brand-subtitle">
          {new Intl.DateTimeFormat('vi-VN', {
            dateStyle: 'full',
            timeZone: calendar?.timeZone
          }).format(new Date())}
        </div>
      </div>

      <nav className="workspace-nav" aria-label="Công cụ">
        {signedIn && (
          <>
            <button
              type="button"
              className="nav-action"
              aria-haspopup="dialog"
              onClick={() => onOpenPanel('history')}
            >
              Lịch sử
            </button>
            <button
              type="button"
              className="nav-action"
              aria-haspopup="dialog"
              onClick={() => onOpenPanel('settings')}
            >
              Cài đặt
            </button>
          </>
        )}
        <button
          className="theme-toggle"
          onClick={onToggleTheme}
          type="button"
          aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
          title={theme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối'}
        >
          <span className="theme-toggle-icon" aria-hidden="true">
            {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
          </span>
          <span>{theme === 'dark' ? 'Sáng' : 'Tối'}</span>
        </button>
      </nav>
      <div className="header-status">
        {auth === null && (
          <span className="status-item is-pending">
            <span className="status-dot" aria-hidden="true"></span>
            Đang kết nối máy chủ…
          </span>
        )}

        {unreachable && (
          <span className="status-item is-error" title={auth?.errorMessage}>
            <span className="status-dot" aria-hidden="true"></span>
            Không kết nối được máy chủ
          </span>
        )}

        {signingIn && (
          <span className="status-item is-pending">
            <span className="status-dot" aria-hidden="true"></span>
            <span className="status-text">Đang đăng nhập trên trình duyệt…</span>
            <button className="link-btn" onClick={onCancelSignIn} type="button">
              Hủy
            </button>
          </span>
        )}

        {auth !== null && !signedIn && !signingIn && (
          <span className="status-item sign-in-actions">
            <button
              className="btn btn-primary btn-sm"
              onClick={onSignInGoogle}
              type="button"
              title="Mở trình duyệt để đăng nhập bằng Google"
            >
              Đăng nhập bằng Google
            </button>
            {auth.devLoginAvailable && (
              <button
                className="link-btn"
                onClick={onSignInDev}
                type="button"
                title="Dùng tài khoản thử nghiệm đã cấu hình"
              >
                Đăng nhập thử
              </button>
            )}
          </span>
        )}

        {signedIn && (
          <span className="status-item account is-ok">
            <span className="status-dot" aria-hidden="true"></span>
            <span className="user-email" title={auth.userEmail ?? undefined}>
              {auth.userEmail ?? 'Đã đăng nhập'}
            </span>
            <button
              className="link-btn"
              onClick={onSignOut}
              title="Đăng xuất khỏi tài khoản"
              type="button"
            >
              Đăng xuất
            </button>
          </span>
        )}

        {signedIn && mode && (
          <span className={`status-item calendar${calendar?.reauthRequired ? ' is-warn' : ''}`}>
            <span className="status-label">
              {mode === 'google' ? 'Lịch Google' : 'Lịch nội bộ'}
            </span>
            {calendar?.reauthRequired && (
              <button
                className="link-btn"
                onClick={onSignInGoogle}
                title="Quyền Google đã mất, đăng nhập lại"
                type="button"
              >
                Kết nối lại Google
              </button>
            )}
            {mode === 'google' && !calendar?.reauthRequired && (
              <button
                className="link-btn"
                onClick={onDisconnectGoogle}
                title="Thu hồi quyền Google, chuyển sang lịch nội bộ"
                type="button"
              >
                Ngắt Google
              </button>
            )}
            {mode === 'local' && googleAvailable && !signingIn && (
              <button
                className="link-btn"
                onClick={onSignInGoogle}
                title="Đăng nhập bằng Google để dùng Google Calendar"
                type="button"
              >
                Kết nối Google
              </button>
            )}
          </span>
        )}

        {calendar?.timeZone && (
          <span className="status-item timezone" title="Múi giờ của lịch">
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
