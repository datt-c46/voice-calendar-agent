import { useRef, useState } from 'react'
import type { LlmKeyChange, LlmKeysStatus } from '../../../shared/backend'
import type { LlmProvider } from '../../../shared/llmProviders'
import { checkedLlmKeys, withChange } from '../utils/llmKeys'
import { useLoad } from './useLoad'

export interface LlmKeysControl {
  /** null until it is known. */
  status: LlmKeysStatus | null
  /** The server did not tell. */
  unreadable: boolean
  retry: () => void
  save: (provider: LlmProvider, apiKey: string) => Promise<void>
  /** Shown at once; taken back when the server refuses it. */
  change: (provider: LlmProvider, change: LlmKeyChange) => Promise<void>
  remove: (provider: LlmProvider) => Promise<void>
}

const readKeys = async (): Promise<LlmKeysStatus> => checkedLlmKeys(await window.api.getLlmKeys())

/**
 * The user's own keys of the online models. Changes are sent one after the other, so the last choice is the one that
 * stays; each throws what the server has against it.
 */
export function useLlmKeys(): LlmKeysControl {
  const { state, retry } = useLoad(readKeys)
  const loaded = state.status === 'ready' ? state.value : null
  const [shown, setShown] = useState<LlmKeysStatus | null>(null)
  /** The server's last answer to a change. */
  const answered = useRef<LlmKeysStatus | null>(null)
  const last = useRef<Promise<unknown>>(Promise.resolve())
  const count = useRef(0)
  const status = shown ?? loaded

  async function run(
    request: () => Promise<LlmKeysStatus>,
    foreseen: LlmKeysStatus | null = null
  ): Promise<void> {
    const turn = ++count.current
    if (foreseen) setShown(foreseen)
    const answer = last.current.then(request)
    last.current = answer.catch(() => undefined)
    try {
      answered.current = checkedLlmKeys(await answer)
    } finally {
      // A later change is on its way: what it leads to is shown already.
      if (turn === count.current) setShown(answered.current)
    }
  }

  return {
    status,
    unreadable: status === null && state.status === 'error',
    retry,
    save: (provider, apiKey) => run(() => window.api.saveLlmKey(provider, apiKey)),
    change: (provider, change) =>
      run(
        () => window.api.changeLlmKey(provider, change),
        status && withChange(status, provider, change)
      ),
    remove: (provider) => run(() => window.api.removeLlmKey(provider))
  }
}
