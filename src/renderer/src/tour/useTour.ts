import { useState } from 'react'
import { deviceSettings, saveDeviceSettings } from '../utils/deviceSettings'

/**
 * Opens by itself until the user has been through the tour or has closed it once, then when they ask for it. `run` goes
 * up each time they ask: the tour starts again from its beginning, also when one was waiting behind Settings.
 */
export function useTour(): {
  open: 'first' | 'asked' | null
  run: number
  begin: () => void
  end: () => void
} {
  const [open, setOpen] = useState<'first' | 'asked' | null>(() =>
    deviceSettings().tourSeen ? null : 'first'
  )
  const [run, setRun] = useState(0)
  return {
    open,
    run,
    begin: () => {
      setOpen('asked')
      setRun((before) => before + 1)
    },
    end: () => {
      if (!open) return
      setOpen(null)
      saveDeviceSettings({ tourSeen: true })
    }
  }
}
