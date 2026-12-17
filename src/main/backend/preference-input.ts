import type { LlmKeyChange, UserSettings } from '../../shared/backend'
import { FEEDBACK_MAX_LENGTH, isFeedbackKind, type FeedbackRequest } from '../../shared/feedback'
import { isLang } from '../../shared/i18n'
import { MAX_TITLES_AT_ONCE, SHORTCUTS, TEXT_SIZES, type WindowSettings } from '../../shared/ipc'
import { isLlmProvider, type LlmProvider } from '../../shared/llmProviders'
import { isLocalModel, type LocalModelId } from '../../shared/localModels'
import { ApiError } from './http'

function invalid(message: string): never {
  throw new ApiError(400, 'VALIDATION_ERROR', message)
}

export function conversationId(value: unknown): string {
  if (typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value))
    return value
  return invalid('Invalid conversation id')
}

export function conversationIds(value: unknown): string[] {
  const ids = Array.isArray(value) ? [...new Set(value.map(conversationId))] : []
  return ids.length >= 1 && ids.length <= MAX_TITLES_AT_ONCE ? ids : invalid('Invalid list of ids')
}

export function pageCursor(value: unknown): string | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'string' && value.length > 0 && value.length <= 200) return value
  return invalid('Invalid page cursor')
}

export function llmProvider(value: unknown): LlmProvider {
  return isLlmProvider(value) ? value : invalid('Unknown provider')
}

/** Only a model of the list: nothing else is ever downloaded or deleted. */
export function localModelId(value: unknown): LocalModelId {
  return isLocalModel(value) ? value : invalid('Unknown model')
}

export function feedback(value: unknown): FeedbackRequest {
  const { kind, message, withDetails } = (value ?? {}) as Record<string, unknown>
  const written = typeof message === 'string' ? message.trim() : ''
  if (!isFeedbackKind(kind) || written === '' || written.length > FEEDBACK_MAX_LENGTH)
    return invalid('Invalid feedback')
  return { kind, message: written, withDetails: withDetails === true }
}

/** A pasted API key: the server checks whether its provider accepts it. */
export function apiKey(value: unknown): string {
  const key = typeof value === 'string' ? value.trim() : ''
  if (/^[A-Za-z0-9._-]{20,300}$/.test(key)) return key
  throw new ApiError(400, 'INVALID_API_KEY', 'Not an API key')
}

/** The server knows which models there are. */
export function llmKeyChange(value: unknown): LlmKeyChange {
  const { model, active } = (value ?? {}) as Record<string, unknown>
  if (model !== undefined && !(typeof model === 'string' && /^[\w./:-]{1,100}$/.test(model)))
    return invalid('Invalid model')
  if (active !== undefined && active !== true) return invalid('Invalid choice of provider')
  if (model === undefined && active === undefined) return invalid('Nothing to change')
  return { ...(model !== undefined ? { model } : {}), ...(active ? { active } : {}) }
}

// Build an allowlisted patch; omitted preferences must keep their server values.
export function settingsPatch(input: unknown): Partial<UserSettings> {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return invalid('Invalid settings')
  const patch: Partial<UserSettings> = {}
  for (const [key, value] of Object.entries(input)) {
    switch (key) {
      case 'language':
        if (!isLang(value)) return invalid('Invalid language')
        patch.language = value
        break
      case 'requireConfirmation':
        if (typeof value !== 'boolean') return invalid('Invalid confirmation option')
        patch.requireConfirmation = value
        break
      case 'defaultEventMinutes':
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 5 || value > 480)
          return invalid('Invalid event length')
        patch.defaultEventMinutes = value
        break
      case 'ttsVoiceId':
        if (
          value !== null &&
          (typeof value !== 'string' ||
            !/^[a-z0-9][a-z0-9_.-]{0,99}$/i.test(value) ||
            value.includes('..'))
        ) {
          return invalid('Invalid voice id')
        }
        patch.ttsVoiceId = value
        break
      case 'timeZone':
        if (
          typeof value !== 'string' ||
          value.length > 64 ||
          !/^[a-z][a-z0-9_+/-]*$/i.test(value.trim())
        )
          return invalid('Invalid time zone')
        try {
          new Intl.DateTimeFormat('vi', { timeZone: value.trim() })
        } catch {
          return invalid('Invalid time zone')
        }
        patch.timeZone = value.trim()
        break
      default:
        return invalid('Unknown setting')
    }
  }
  if (!Object.keys(patch).length) return invalid('Nothing to save')
  return patch
}

export function windowSettings(input: unknown): WindowSettings {
  const { textSize, alwaysOnTop, shortcut } = (input ?? {}) as Record<string, unknown>
  const size = TEXT_SIZES.find((known) => known === textSize)
  const accelerator = SHORTCUTS.find((known) => known === shortcut) ?? null
  if (
    size === undefined ||
    typeof alwaysOnTop !== 'boolean' ||
    (shortcut !== null && accelerator === null)
  )
    return invalid('Invalid window settings')
  return { textSize: size, alwaysOnTop, shortcut: accelerator }
}
