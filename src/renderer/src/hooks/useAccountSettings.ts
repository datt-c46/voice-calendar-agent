import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import type { UserSettings } from '../../../shared/backend'
import {
  AccountSettings,
  checkedSettings,
  type AccountSettingsView
} from '../utils/accountSettings'
import { useLoad, type LoadState } from './useLoad'

/** The settings kept with the account, and how to change them. */
export interface AccountControls extends AccountSettingsView {
  save: AccountSettings['save']
}

const noSubscription = (): (() => void) => () => undefined
const noView = (): null => null

/** `account` is null until the settings are loaded. `onSaved` also runs for changes saved after the dialog closed. */
export function useAccountSettings(onSaved: (patch: Partial<UserSettings>) => void): {
  account: AccountControls | null
  status: LoadState<unknown>['status']
  retry: () => void
} {
  const latest = useRef(onSaved)
  useEffect(() => {
    latest.current = onSaved
  }, [onSaved])

  const load = useCallback(
    async () =>
      new AccountSettings(checkedSettings(await window.api.getUserSettings()), {
        send: (patch) => window.api.updateUserSettings(patch),
        onSaved: (patch) => latest.current(patch)
      }),
    []
  )
  const { state, retry } = useLoad(load)
  const store = state.status === 'ready' ? state.value : null
  const view = useSyncExternalStore(
    store?.subscribe ?? noSubscription,
    store?.getView ?? (noView as () => AccountSettingsView | null)
  )
  return {
    account: store && view ? { ...view, save: store.save } : null,
    status: state.status,
    retry
  }
}
