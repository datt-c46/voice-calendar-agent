import { useSyncExternalStore } from 'react'
import {
  deviceSettings,
  onDeviceSettingsChange,
  type DeviceSettings
} from '../utils/deviceSettings'

/** The settings of this machine; the component is drawn again when one changes. */
export function useDeviceSettings(): DeviceSettings {
  return useSyncExternalStore(onDeviceSettingsChange, deviceSettings)
}
