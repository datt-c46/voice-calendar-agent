import { useEffect, useState } from 'react'
import { parseIpcError } from '../../../shared/errors'
import { themeOf, type Theme } from '../look/look'
import { saveDeviceSettings } from '../utils/deviceSettings'
import { useDeviceSettings } from './useDeviceSettings'
import { useMediaQuery } from './useMediaQuery'

/** The theme on screen (look/look.ts puts it there), and a switch to the other one. */
export function useTheme(): { theme: Theme; toggle: () => void } {
  const { theme: chosen } = useDeviceSettings()
  const theme = themeOf(chosen, useMediaQuery('(prefers-color-scheme: dark)'))
  return {
    theme,
    toggle: () => saveDeviceSettings({ theme: theme === 'dark' ? 'light' : 'dark' })
  }
}

/** Hands the window's settings to the main process. False: another application already uses the chosen shortcut. */
export function useWindowSettings(): boolean {
  const { textSize, alwaysOnTop, shortcut } = useDeviceSettings()
  const [shortcutActive, setShortcutActive] = useState(true)

  useEffect(() => {
    let current = true
    window.api
      .applyWindowSettings({ textSize, alwaysOnTop, shortcut })
      .then((result) => current && setShortcutActive(shortcut === null || result.shortcutActive))
      .catch((err) => console.warn('Failed to apply window settings:', parseIpcError(err).message))
    return () => {
      current = false
    }
  }, [textSize, alwaysOnTop, shortcut])

  return shortcutActive
}
