import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { UserSettings } from '../../../shared/backend'
import type { PiperVoiceModelInfo } from '../../../shared/ipc'
import './settings-panel.css'

interface SettingsPanelProps {
  onSaved: () => void
}

type LoadState<T> = { status: 'loading' | 'error' } | { status: 'ready'; value: T }

function useLoad<T>(read: () => Promise<T>): { state: LoadState<T>; retry: () => void } {
  const [state, setState] = useState<LoadState<T>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    async function load(): Promise<void> {
      try {
        const value = await read()
        if (current) setState({ status: 'ready', value })
      } catch {
        if (current) setState({ status: 'error' })
      }
    }
    void load()
    return () => {
      current = false
    }
  }, [read, attempt])

  function retry(): void {
    setState({ status: 'loading' })
    setAttempt((previous) => previous + 1)
  }

  return { state, retry }
}

function checkedSettings(settings: UserSettings): UserSettings {
  if (
    !settings ||
    typeof settings.timeZone !== 'string' ||
    !['auto', 'vi', 'en'].includes(settings.language) ||
    !(settings.ttsVoiceId === null || typeof settings.ttsVoiceId === 'string') ||
    typeof settings.requireConfirmation !== 'boolean'
  ) {
    throw new Error('Cài đặt không hợp lệ.')
  }
  return settings
}

async function readSettings(): Promise<UserSettings> {
  return checkedSettings(await window.api.getUserSettings())
}

async function readVoices(): Promise<PiperVoiceModelInfo[]> {
  const voices = await window.api.getPiperVoices()
  return voices.filter(
    (voice) =>
      voice &&
      typeof voice.id === 'string' &&
      voice.id.length > 0 &&
      typeof voice.name === 'string' &&
      typeof voice.lang === 'string' &&
      /^vi(?:[-_]|$)/i.test(voice.lang)
  )
}

function validTimeZone(timeZone: string): boolean {
  // Intl cũng chấp nhận độ lệch như +07:00; đây không phải tên múi giờ IANA.
  if (!/^[a-z]/i.test(timeZone)) return false
  try {
    new Intl.DateTimeFormat('vi', { timeZone })
    return true
  } catch {
    return false
  }
}

function changes(saved: UserSettings, draft: UserSettings): Partial<UserSettings> {
  const patch: Partial<UserSettings> = {}
  const timeZone = draft.timeZone.trim()
  if (timeZone !== saved.timeZone) patch.timeZone = timeZone
  if (draft.ttsVoiceId !== saved.ttsVoiceId) patch.ttsVoiceId = draft.ttsVoiceId
  if (draft.requireConfirmation !== saved.requireConfirmation) {
    patch.requireConfirmation = draft.requireConfirmation
  }
  if (saved.language !== 'vi') patch.language = 'vi'
  return patch
}

export function SettingsPanel({ onSaved }: SettingsPanelProps): React.JSX.Element {
  const { state, retry } = useLoad(readSettings)
  if (state.status === 'ready') return <SettingsForm initial={state.value} onSaved={onSaved} />
  return (
    <div className="settings-panel">
      {state.status === 'loading' ? (
        <p role="status">Đang tải cài đặt…</p>
      ) : (
        <>
          <p role="alert">Không tải được cài đặt.</p>
          <button type="button" className="btn" onClick={retry}>
            Tải lại cài đặt
          </button>
        </>
      )}
    </div>
  )
}

function SettingsForm({
  initial,
  onSaved
}: SettingsPanelProps & { initial: UserSettings }): React.JSX.Element {
  const [saved, setSaved] = useState(initial)
  const [draft, setDraft] = useState(initial)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [zoneTouched, setZoneTouched] = useState(false)
  const zoneInput = useRef<HTMLInputElement>(null)
  const id = useId()
  const { state: voices, retry: retryVoices } = useLoad(readVoices)
  const choices = voices.status === 'ready' ? voices.value : []
  const savedVoiceMissing =
    saved.ttsVoiceId !== null && !choices.some((voice) => voice.id === saved.ttsVoiceId)
  const saving = saveState === 'saving'
  const patch = changes(saved, draft)
  const dirty = Object.keys(patch).length > 0
  const zoneInvalid = zoneTouched && !validTimeZone(draft.timeZone.trim())

  function edit(fields: Partial<UserSettings>): void {
    setDraft((previous) => ({ ...previous, ...fields }))
    setSaveState('idle')
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (saving || !dirty) return
    if (!validTimeZone(draft.timeZone.trim())) {
      setZoneTouched(true)
      zoneInput.current?.focus()
      return
    }
    setSaveState('saving')
    try {
      const result = checkedSettings(await window.api.updateUserSettings(patch))
      setSaved(result)
      setDraft(result)
      setZoneTouched(false)
      setSaveState('saved')
    } catch {
      setSaveState('error')
      return
    }
    onSaved()
  }

  return (
    <form className="settings-panel" onSubmit={save} noValidate>
      <div className="settings-field">
        <label htmlFor={id + '-zone'}>Múi giờ của lịch</label>
        <input
          id={id + '-zone'}
          ref={zoneInput}
          className="settings-control"
          value={draft.timeZone}
          onChange={(event) => edit({ timeZone: event.target.value })}
          onBlur={() => setZoneTouched(true)}
          disabled={saving}
          required
          autoComplete="off"
          spellCheck={false}
          aria-invalid={zoneInvalid}
          aria-describedby={id + '-zone-hint'}
        />
        <p id={id + '-zone-hint'} className="settings-hint" aria-live="polite">
          {zoneInvalid
            ? 'Múi giờ không hợp lệ. Hãy nhập theo dạng Khu_vực/Thành_phố, ví dụ: Asia/Ho_Chi_Minh.'
            : 'Nhập theo dạng Khu_vực/Thành_phố, ví dụ: Asia/Ho_Chi_Minh.'}
        </p>
      </div>

      <div className="settings-field">
        <label htmlFor={id + '-voice'}>Giọng đọc tiếng Việt</label>
        <select
          id={id + '-voice'}
          className="settings-control"
          value={draft.ttsVoiceId ?? ''}
          onChange={(event) => edit({ ttsVoiceId: event.target.value || null })}
          disabled={saving || (choices.length === 0 && saved.ttsVoiceId === null)}
          aria-describedby={id + '-voice-hint'}
        >
          <option value="">Giọng mặc định của máy chủ</option>
          {savedVoiceMissing && (
            <option value={saved.ttsVoiceId ?? ''}>Giọng đã lưu: {saved.ttsVoiceId}</option>
          )}
          {choices.map((voice) => (
            <option key={voice.id} value={voice.id}>
              {voice.name || voice.id}
            </option>
          ))}
        </select>
        <p id={id + '-voice-hint'} className="settings-hint" role="status">
          {voices.status === 'loading' && 'Đang tải danh sách giọng đọc…'}
          {voices.status === 'error' &&
            'Không tải được danh sách giọng đọc. Bạn vẫn có thể lưu các cài đặt khác.'}
          {voices.status === 'ready' && choices.length === 0 && 'Chưa có giọng tiếng Việt để chọn.'}
          {voices.status === 'ready' &&
            choices.length > 0 &&
            savedVoiceMissing &&
            'Giọng đã lưu không có trong danh sách hiện tại.'}
        </p>
        {voices.status !== 'loading' && choices.length === 0 && (
          <button type="button" className="btn" disabled={saving} onClick={retryVoices}>
            Tải lại danh sách giọng
          </button>
        )}
      </div>

      <div className="settings-confirmation">
        <label>
          <input
            type="checkbox"
            checked={draft.requireConfirmation}
            onChange={(event) => edit({ requireConfirmation: event.target.checked })}
            disabled={saving}
            aria-describedby={id + '-confirmation-hint'}
          />
          Hỏi trước khi sửa hoặc xóa sự kiện
        </label>
        <p id={id + '-confirmation-hint'} className="settings-hint">
          {draft.requireConfirmation
            ? 'Trợ lý sẽ chờ bạn xác nhận trước khi sửa hoặc xóa sự kiện.'
            : 'Khi tắt, trợ lý có thể sửa hoặc xóa sự kiện mà không hỏi lại.'}
        </p>
      </div>

      <div className="settings-actions">
        {saved.language !== 'vi' && (
          <p className="settings-hint">Khi lưu, ngôn ngữ của trợ lý sẽ chuyển sang tiếng Việt.</p>
        )}
        <p className="settings-feedback" role="status">
          {saving && 'Đang lưu cài đặt…'}
          {saveState === 'saved' && 'Đã lưu cài đặt.'}
        </p>
        {saveState === 'error' && (
          <p role="alert">Không lưu được cài đặt. Các lựa chọn của bạn vẫn còn ở đây.</p>
        )}
        <button type="submit" className="btn btn-primary" disabled={saving || !dirty}>
          {saveState === 'error' ? 'Thử lưu lại' : 'Lưu cài đặt'}
        </button>
      </div>
    </form>
  )
}
