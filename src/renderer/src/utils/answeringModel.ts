import type { LlmKeysStatus } from '../../../shared/backend'
import type { LocalLlmStatusDTO } from '../../../shared/ipc'
import type { LlmProvider } from '../../../shared/llmProviders'
import { keyOf, usesLlm } from './llmKeys'

/** The language model that is asked what the built-in sentences do not cover. */
export type AnsweringModel =
  /** `name`: the model; `provider`: the online service whose key asks it. */
  | { kind: 'cloud'; name: string; provider: LlmProvider }
  | { kind: 'local'; name: string; state: 'ready' | 'loading' | 'no-runtime' }
  /** There is none: no key was saved, or the server does without. */
  | { kind: 'none' }

/** The model on this computer is chosen and there. Without Ollama it cannot answer, but no other one does instead. */
export const usesLocal = (chosen: boolean, local: LocalLlmStatusDTO | null): boolean =>
  chosen && (local?.state === 'installed' || local?.state === 'no-runtime')

/** null: not known yet. While the model on this computer is still being downloaded, the online one goes on. */
export function answeringModel(
  localChosen: boolean,
  local: LocalLlmStatusDTO | null,
  keys: LlmKeysStatus | null
): AnsweringModel | null {
  if (localChosen && local === null) return null
  if (local !== null && usesLocal(localChosen, local)) {
    const { state, memory, model: name } = local
    if (state === 'no-runtime') return { kind: 'local', name, state }
    return { kind: 'local', name, state: memory === 'loading' ? 'loading' : 'ready' }
  }
  if (keys === null) return null
  const key = usesLlm(keys) && keys.active !== null ? keyOf(keys, keys.active) : undefined
  return key ? { kind: 'cloud', name: key.model, provider: key.provider } : { kind: 'none' }
}

/** Another one answers from now on; the state of the one on this computer does not count. */
export const isSameModel = (a: AnsweringModel, b: AnsweringModel): boolean =>
  a.kind === b.kind && (a.kind === 'none' || b.kind === 'none' || a.name === b.name)

/** It can be asked anything, not only about the calendar. */
export const canChat = (model: AnsweringModel | null): boolean =>
  model?.kind === 'cloud' || (model?.kind === 'local' && model.state !== 'no-runtime')
