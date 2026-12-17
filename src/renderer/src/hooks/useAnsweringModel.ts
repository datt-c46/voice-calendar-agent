import { useEffect, useState } from 'react'
import type { LlmKeysStatus } from '../../../shared/backend'
import { parseIpcError } from '../../../shared/errors'
import { answeringModel, isSameModel, type AnsweringModel } from '../utils/answeringModel'
import { checkedLlmKeys } from '../utils/llmKeys'
import { useDeviceSettings } from './useDeviceSettings'
import { useLocalLlm } from './useLocalLlm'
import { useLocalLlmReady } from './useLocalLlmReady'

/**
 * The language model that answers `account` (null: signed out); null until it is known. One on this computer is kept in
 * memory while it is chosen. The keys are read again each time the settings are closed: they are entered there.
 */
export function useAnsweringModel(
  account: string | null,
  settingsOpen: boolean
): AnsweringModel | null {
  const { localLlm, localModel } = useDeviceSettings()
  const localChosen = localLlm && account !== null
  const { chosen: local } = useLocalLlm(localChosen)
  useLocalLlmReady(localChosen ? localModel : null, local?.state === 'installed')
  const [known, setKnown] = useState<{ account: string; keys: LlmKeysStatus } | null>(null)

  useEffect(() => {
    if (account === null || settingsOpen) return
    let current = true
    async function read(of: string): Promise<void> {
      try {
        const keys = checkedLlmKeys(await window.api.getLlmKeys())
        if (current) setKnown({ account: of, keys })
      } catch (err) {
        console.warn('Failed to load the keys:', parseIpcError(err).message)
      }
    }
    void read(account)
    return () => {
      current = false
    }
  }, [account, settingsOpen])

  // Right after another one was chosen it takes a moment until it is known: until then, the one before.
  const [last, setLast] = useState<{ account: string; model: AnsweringModel } | null>(null)
  if (account === null) return null
  const lastModel = last?.account === account ? last.model : null
  const keys = known?.account === account ? known.keys : null
  const model = answeringModel(localChosen, local, keys)
  if (model && !(lastModel && isSameModel(lastModel, model))) setLast({ account, model })
  return model ?? lastModel
}
