import { useEffect, useState } from 'react'

/** Chromium lists these besides the real devices; choosing no device means the same. */
const ALIASES = ['', 'default', 'communications']

/** The microphones or speakers connected now; null until they are known. */
export function useMediaDevices(kind: 'audioinput' | 'audiooutput'): MediaDeviceInfo[] | null {
  const [devices, setDevices] = useState<MediaDeviceInfo[] | null>(null)

  useEffect(() => {
    let current = true
    const media = navigator.mediaDevices
    async function read(): Promise<void> {
      const all = await media.enumerateDevices().catch(() => [])
      if (current)
        setDevices(
          all.filter((device) => device.kind === kind && !ALIASES.includes(device.deviceId))
        )
    }
    void read()
    media.addEventListener('devicechange', read)
    return () => {
      current = false
      media.removeEventListener('devicechange', read)
    }
  }, [kind])

  return devices
}
