import { useEffect, useState } from 'react'
import type { LocalLlmStatusDTO, LocalLlmTestDTO } from '../../../shared/ipc'
import { usesLocal } from '../utils/answeringModel'
import { saveDeviceSettings } from '../utils/deviceSettings'
import { useDeviceSettings } from './useDeviceSettings'

/** How soon to look again: a download moves on, the model is being read, Ollama may be opened or closed at any time. */
function nextLookMs({ state, memory }: LocalLlmStatusDTO, wanted: boolean): number | null {
  if (state === 'downloading') return 500
  if (state === 'no-runtime') return 3000
  if (state === 'installed' && wanted) return memory === 'loaded' ? 15_000 : 1500
  return null
}

/** The same object as long as it says the same, so nothing is drawn again for it. */
const unchanged = (before: LocalLlmStatusDTO | null, next: LocalLlmStatusDTO): LocalLlmStatusDTO =>
  before !== null && JSON.stringify(before) === JSON.stringify(next) ? before : next

export interface LocalLlmControl {
  /** null until it is known. */
  status: LocalLlmStatusDTO | null
  /** It is the one that is asked. */
  inUse: boolean
  turnOn: (on: boolean) => void
  /** Downloads the model and turns it on, also when Settings is closed meanwhile. */
  download: () => Promise<void>
  cancelDownload: () => Promise<void>
  /** Asks it one short question, whether it is in use or not. */
  test: () => Promise<LocalLlmTestDTO>
  /** False when it is still there. */
  remove: () => Promise<boolean>
}

/** The language model on this computer; the main process looks after the download. `active`: somebody wants to know. */
export function useLocalLlm(active = true): LocalLlmControl {
  const { localLlm: wanted } = useDeviceSettings()
  const [status, setStatus] = useState<LocalLlmStatusDTO | null>(null)
  const state = status?.state
  // Nobody has looked since: it may be anything by the next time.
  if (!active && status !== null) setStatus(null)

  useEffect(() => {
    if (!active) return
    let current = true
    let timer: ReturnType<typeof setTimeout> | undefined
    async function look(): Promise<void> {
      const next = await window.api.getLocalLlm()
      if (!current) return
      setStatus((before) => unchanged(before, next))
      const delay = nextLookMs(next, wanted)
      if (delay !== null) timer = setTimeout(() => void look(), delay)
    }
    void look()
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [active, state, wanted])

  return {
    status,
    inUse: usesLocal(wanted, status),
    turnOn: (on) => saveDeviceSettings({ localLlm: on }),
    async download() {
      saveDeviceSettings({ localLlm: true })
      setStatus(await window.api.downloadLocalLlm())
    },
    async cancelDownload() {
      saveDeviceSettings({ localLlm: false })
      setStatus(await window.api.cancelLocalLlmDownload())
    },
    test: () => window.api.testLocalLlm(),
    async remove() {
      const next = await window.api.removeLocalLlm()
      setStatus(next)
      if (next.state !== 'not-installed') return false
      saveDeviceSettings({ localLlm: false })
      return true
    }
  }
}
