import { useState } from 'react'
import { deviceSettings, saveDeviceSettings } from '../utils/deviceSettings'

/** Opens by itself until the user has been through the tour or has closed it once, then when they ask for it. */
export function useTour(): {
  open: 'first' | 'asked' | null
  begin: () => void
  end: () => void
} {
  const [open, setOpen] = useState<'first' | 'asked' | null>(() =>
    deviceSettings().tourSeen ? null : 'first'
  )
  return {
    open,
    begin: () => setOpen('asked'),
    end: () => {
      if (!open) return
      setOpen(null)
      saveDeviceSettings({ tourSeen: true })
    }
  }
}
