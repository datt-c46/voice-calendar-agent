import { useEffect, useState } from 'react'
import { useText } from '../hooks/useText'
import { CheckIcon, CopyIcon } from './icons'

/** How long the button says what came of the click. */
const TOLD_MS = 2_000

export function CopyButton({ text, label }: { text: string; label: string }): React.JSX.Element {
  const { chat: t } = useText()
  const [result, setResult] = useState<'copied' | 'copyFailed' | null>(null)

  useEffect(() => {
    if (result === null) return
    const timer = setTimeout(() => setResult(null), TOLD_MS)
    return () => clearTimeout(timer)
  }, [result])

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(text)
      setResult('copied')
    } catch (err) {
      console.warn('[Chat] Could not copy:', err)
      setResult('copyFailed')
    }
  }

  return (
    <button className="copy-btn" type="button" onClick={() => void copy()}>
      {result === 'copied' ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
      {result === null ? label : t[result]}
    </button>
  )
}
