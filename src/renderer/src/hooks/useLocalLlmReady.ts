import { useEffect } from 'react'
import type { LocalModelId } from '../../../shared/localModels'

/** Shorter than the time Ollama keeps a model nobody asks for. */
const AGAIN_MS = 4 * 60_000

const keep = (model: LocalModelId | null): void =>
  void window.api.keepLocalLlmReady(model).catch(() => undefined)

/**
 * Keeps the `wanted` model on this computer in memory: it is read when it is chosen or the app opens, so the first
 * message does not wait for it, and let go when another one is chosen. `installed` turning true means that Ollama was
 * started only now.
 */
export function useLocalLlmReady(wanted: LocalModelId | null, installed: boolean): void {
  useEffect(() => {
    if (wanted === null) return
    keep(wanted)
    const timer = setInterval(() => keep(wanted), AGAIN_MS)
    return () => {
      clearInterval(timer)
      keep(null)
    }
  }, [wanted])

  useEffect(() => {
    if (wanted !== null && installed) keep(wanted)
  }, [wanted, installed])
}
