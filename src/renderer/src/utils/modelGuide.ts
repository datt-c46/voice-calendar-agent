import type { LlmKeysStatus } from '../../../shared/backend'
import type { LocalLlmStatusDTO } from '../../../shared/ipc'

/** What is known of the models on this computer (useLocalLlm). */
interface LocalModels {
  /** null until it is known. */
  models: readonly LocalLlmStatusDTO[] | null
  /** The chosen one answers. */
  inUse: boolean
}

/**
 * Whether the guide to a model stands at the top of the AI tab: when it was asked for (`asked`), or when the user has
 * no model at all, that is no saved online key and no model on this computer in use or downloaded. Not while that is
 * still being read, so it does not come and go at once, and not for a server that asks no model anything.
 */
export function showsModelGuide(
  asked: boolean,
  keys: LlmKeysStatus | null,
  local: LocalModels
): boolean {
  if (asked) return true
  if (keys === null || !keys.enabled || local.models === null) return false
  if (keys.keys.some(({ configured }) => configured)) return false
  return !local.inUse && !local.models.some(({ state }) => state === 'installed')
}
