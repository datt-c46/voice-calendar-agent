import { useSyncExternalStore } from 'react'
import type { Lang } from '../../../shared/backend'
import { getLang, onLangChange, text, type Messages } from '../../../shared/i18n'

/** The chosen language; the component is drawn again when it changes. */
export function useLang(): Lang {
  return useSyncExternalStore(onLangChange, getLang)
}

/** The texts of the chosen language. */
export function useText(): Messages {
  useLang()
  return text()
}
