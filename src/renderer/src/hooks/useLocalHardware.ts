import { useSyncExternalStore } from 'react'
import type { LocalHardware } from '../../../shared/localModels'

export interface LocalHardwareState {
  /** null while it is being read, and when it could not be read. */
  hardware: LocalHardware | null
  loading: boolean
}

export interface LocalHardwareStore {
  subscribe: (listener: () => void) => () => void
  snapshot: () => LocalHardwareState
}

/** Reads once, when the first one subscribes, and tells everybody; what fails says null. Never throws. */
export function createLocalHardwareStore(read: () => Promise<LocalHardware>): LocalHardwareStore {
  let state: LocalHardwareState = { hardware: null, loading: true }
  let asked = false
  const listeners = new Set<() => void>()

  function ask(): void {
    if (asked) return
    asked = true
    void Promise.resolve()
      .then(read)
      .catch(() => null)
      .then((hardware) => {
        state = { hardware, loading: false }
        for (const listener of listeners) listener()
      })
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      ask()
      return () => void listeners.delete(listener)
    },
    snapshot: () => state
  }
}

const store = createLocalHardwareStore(() => window.api.getLocalLlmHardware())

/** What this computer has for the models on it (SLM): read once per app session, when it is first needed. */
export function useLocalHardware(): LocalHardwareState {
  return useSyncExternalStore(store.subscribe, store.snapshot)
}
