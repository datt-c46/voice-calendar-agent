import { useEffect, useState } from 'react'

export type LoadState<T> =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: T }

/** Reads something once it is shown, and again on `retry` or when `read` changes. */
export function useLoad<T>(read: () => Promise<T>): { state: LoadState<T>; retry: () => void } {
  const [state, setState] = useState<LoadState<T>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    async function load(): Promise<void> {
      try {
        const value = await read()
        if (current) setState({ status: 'ready', value })
      } catch {
        if (current) setState({ status: 'error' })
      }
    }
    void load()
    return () => {
      current = false
    }
  }, [read, attempt])

  function retry(): void {
    setState({ status: 'loading' })
    setAttempt((previous) => previous + 1)
  }

  return { state, retry }
}
