import { useEffect, useState } from 'react'
import type { LocalLlmStatusDTO, LocalLlmTestDTO } from '../../../shared/ipc'
import type { LocalModelId } from '../../../shared/localModels'
import { usesLocal } from '../utils/answeringModel'
import { saveDeviceSettings } from '../utils/deviceSettings'
import { useDeviceSettings } from './useDeviceSettings'

const DOWNLOADING_MS = 500

const statusOf = (
  models: readonly LocalLlmStatusDTO[] | null,
  id: LocalModelId
): LocalLlmStatusDTO | null => models?.find((model) => model.id === id) ?? null

/** How soon to look again: a download moves on, the model is being read, Ollama may be opened or closed at any time. */
function nextLookMs(
  models: readonly LocalLlmStatusDTO[],
  wanted: LocalModelId | null
): number | null {
  if (models.some(({ state }) => state === 'downloading')) return DOWNLOADING_MS
  if (models.some(({ state }) => state === 'no-runtime')) return 3000
  const model = wanted === null ? null : statusOf(models, wanted)
  if (model?.state === 'installed') return model.memory === 'loaded' ? 15_000 : 1500
  return null
}

/** The same object as long as it says the same, so nothing is drawn again for it. */
const unchanged = (
  before: LocalLlmStatusDTO[] | null,
  next: LocalLlmStatusDTO[]
): LocalLlmStatusDTO[] =>
  before !== null && JSON.stringify(before) === JSON.stringify(next) ? before : next

export interface LocalLlmControl {
  /** All there are to choose from; null until it is known. */
  models: LocalLlmStatusDTO[] | null
  /** The one the user chose last, whether it is there or not. */
  chosen: LocalLlmStatusDTO | null
  /** The chosen one is the one that is asked. */
  inUse: boolean
  /** An online one answers from now on. */
  turnOff: () => void
  use: (id: LocalModelId) => void
  /** Downloads a model and turns it on (also when Settings is closed meanwhile), unless another one is in use. */
  download: (id: LocalModelId) => Promise<void>
  cancelDownload: (id: LocalModelId) => Promise<void>
  /** Asks it one short question, whether it is in use or not. */
  test: (id: LocalModelId) => Promise<LocalLlmTestDTO>
  /** False when it is still there. */
  remove: (id: LocalModelId) => Promise<boolean>
}

/** The language models on this computer; the main process looks after the downloads. `active`: somebody wants to know. */
export function useLocalLlm(active = true): LocalLlmControl {
  const { localLlm, localModel } = useDeviceSettings()
  const [models, setModels] = useState<LocalLlmStatusDTO[] | null>(null)
  const wanted = localLlm ? localModel : null
  const states = models?.map(({ state }) => state).join()
  // Nobody has looked since: it may be anything by the next time.
  if (!active && models !== null) setModels(null)

  useEffect(() => {
    if (!active) return
    let current = true
    let timer: ReturnType<typeof setTimeout> | undefined
    async function look(): Promise<void> {
      const next = await window.api.getLocalLlms()
      if (!current) return
      setModels((before) => unchanged(before, next))
      const delay = nextLookMs(next, wanted)
      if (delay !== null) timer = setTimeout(() => void look(), delay)
    }
    void look()
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [active, states, wanted])

  const chosen = statusOf(models, localModel)
  const inUse = usesLocal(localLlm, chosen)

  return {
    models,
    chosen,
    inUse,
    turnOff: () => saveDeviceSettings({ localLlm: false }),
    use: (id) => saveDeviceSettings({ localLlm: true, localModel: id }),
    async download(id) {
      // The one in use goes on until the user says so: no online one is asked meanwhile.
      if (!inUse) saveDeviceSettings({ localLlm: true, localModel: id })
      setModels(await window.api.downloadLocalLlm(id))
    },
    async cancelDownload(id) {
      if (id === wanted) saveDeviceSettings({ localLlm: false })
      setModels(await window.api.cancelLocalLlmDownload(id))
    },
    test: (id) => window.api.testLocalLlm(id),
    async remove(id) {
      const next = await window.api.removeLocalLlm(id)
      setModels(next)
      if (statusOf(next, id)?.state !== 'not-installed') return false
      if (id === wanted) saveDeviceSettings({ localLlm: false })
      return true
    }
  }
}
