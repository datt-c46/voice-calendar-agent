import { useEffect, useState, useSyncExternalStore } from 'react'
import { onWakePhraseChange, wakePhraseOf } from '../utils/preferences'
import { useLang } from './useText'

export interface WakePhrase {
  /** What to say to wake the assistant, in the chosen language. */
  phrase: string
  /** null until it is known whether the on-device model of the language is installed. */
  available: boolean | null
}

/** Tells the main process which language and wake phrase to listen for. */
export function useWakePhrase(): WakePhrase {
  const language = useLang()
  const phrase = useSyncExternalStore(onWakePhraseChange, () => wakePhraseOf(language))
  const [available, setAvailable] = useState<boolean | null>(null)

  useEffect(() => {
    let current = true
    window.api
      .setPreferences({ language, wakePhrase: phrase })
      .then((status) => current && setAvailable(status.available))
      .catch(() => current && setAvailable(false))
    return () => {
      current = false
    }
  }, [language, phrase])

  return { phrase, available }
}
