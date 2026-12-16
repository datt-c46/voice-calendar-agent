import { useEffect } from 'react'

/** Shorter than the time Ollama keeps a model nobody asks for. */
const AGAIN_MS = 4 * 60_000

const keep = (wanted: boolean): void =>
  void window.api.keepLocalLlmReady(wanted).catch(() => undefined)

/**
 * Keeps the model on this computer in memory while it is `wanted`: it is read when it is chosen or the app opens, so
 * the first message does not wait for it, and let go when another one is chosen. `installed` turning true means that
 * Ollama was started only now.
 */
export function useLocalLlmReady(wanted: boolean, installed: boolean): void {
  useEffect(() => {
    if (!wanted) return
    keep(true)
    const timer = setInterval(() => keep(true), AGAIN_MS)
    return () => {
      clearInterval(timer)
      keep(false)
    }
  }, [wanted])

  useEffect(() => {
    if (wanted && installed) keep(true)
  }, [wanted, installed])
}
