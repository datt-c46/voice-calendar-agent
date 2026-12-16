import type { LlmKeyChange, LlmKeysStatus, LlmKeyStatus } from '../../../shared/backend'
import { isLlmProvider, type LlmProvider } from '../../../shared/llmProviders'

const isText = (value: unknown): value is string => typeof value === 'string'

function isKeyStatus(value: LlmKeyStatus | null | undefined): value is LlmKeyStatus {
  return (
    isLlmProvider(value?.provider) &&
    typeof value.configured === 'boolean' &&
    (value.keyHint === null || isText(value.keyHint)) &&
    isText(value.model) &&
    Array.isArray(value.models) &&
    value.models.every(isText)
  )
}

/** The answer comes from another process: never trust its shape. Providers this app does not know are left out. */
export function checkedLlmKeys(status: LlmKeysStatus): LlmKeysStatus {
  if (!status || typeof status.enabled !== 'boolean' || !Array.isArray(status.keys))
    throw new Error('Invalid state of the keys')
  return {
    enabled: status.enabled,
    active: isLlmProvider(status.active) ? status.active : null,
    keys: status.keys.filter(isKeyStatus)
  }
}

/** One of the keys is in use: an online model answers unless the one on this computer does. */
export const usesLlm = (status: LlmKeysStatus): boolean => status.enabled && status.active !== null

export function keyOf(status: LlmKeysStatus, provider: LlmProvider): LlmKeyStatus | undefined {
  return status.keys.find((key) => key.provider === provider)
}

/** What the server is going to answer to a change, so a menu need not wait for it. */
export function withChange(
  status: LlmKeysStatus,
  provider: LlmProvider,
  { model, active }: LlmKeyChange
): LlmKeysStatus {
  return {
    ...status,
    active: active ? provider : status.active,
    keys: status.keys.map((key) =>
      key.provider === provider && model !== undefined ? { ...key, model } : key
    )
  }
}
