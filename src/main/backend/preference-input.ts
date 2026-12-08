import type { UserSettings } from '../../shared/backend'
import { ApiError } from './http'

function invalid(message: string): never {
  throw new ApiError(400, 'VALIDATION_ERROR', message)
}

export function conversationId(value: unknown): string {
  if (typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value))
    return value
  return invalid('Mã hội thoại không hợp lệ.')
}

export function pageCursor(value: unknown): string | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'string' && value.length > 0 && value.length <= 200) return value
  return invalid('Vị trí trang không hợp lệ.')
}

// Build an allowlisted patch; omitted preferences must keep their server values.
export function settingsPatch(input: unknown): Partial<UserSettings> {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return invalid('Cài đặt không hợp lệ.')
  const patch: Partial<UserSettings> = {}
  for (const [key, value] of Object.entries(input)) {
    switch (key) {
      case 'language':
        if (value !== 'vi') return invalid('Ngôn ngữ không hợp lệ.')
        patch.language = value
        break
      case 'requireConfirmation':
        if (typeof value !== 'boolean') return invalid('Tùy chọn xác nhận không hợp lệ.')
        patch.requireConfirmation = value
        break
      case 'ttsVoiceId':
        if (
          value !== null &&
          (typeof value !== 'string' ||
            !/^[a-z0-9][a-z0-9_.-]{0,99}$/i.test(value) ||
            value.includes('..'))
        ) {
          return invalid('Mã giọng đọc không hợp lệ.')
        }
        patch.ttsVoiceId = value
        break
      case 'timeZone':
        if (
          typeof value !== 'string' ||
          value.length > 64 ||
          !/^[a-z][a-z0-9_+/-]*$/i.test(value.trim())
        )
          return invalid('Múi giờ không hợp lệ.')
        try {
          new Intl.DateTimeFormat('vi', { timeZone: value.trim() })
        } catch {
          return invalid('Múi giờ không hợp lệ.')
        }
        patch.timeZone = value.trim()
        break
      default:
        return invalid('Tùy chọn không được hỗ trợ.')
    }
  }
  if (!Object.keys(patch).length) return invalid('Không có cài đặt nào để lưu.')
  return patch
}
