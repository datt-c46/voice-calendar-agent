import { useMediaDevices } from '../../hooks/useMediaDevices'
import { useText } from '../../hooks/useText'
import { SelectRow } from './controls'

/** Picks a microphone or a speaker. The empty id is the system's default device. */
export function DeviceRow({
  label,
  hint,
  kind,
  value,
  onChange
}: {
  label: string
  hint?: string
  kind: 'audioinput' | 'audiooutput'
  value: string
  onChange: (id: string) => void
}): React.JSX.Element {
  const { settings: t } = useText()
  const devices = useMediaDevices(kind)
  const listed = value === '' || devices?.some((device) => device.deviceId === value)
  return (
    <SelectRow
      label={label}
      hint={devices !== null && !listed ? t.deviceMissingHint : hint}
      value={value}
      options={[
        { value: '', label: t.systemDevice },
        ...(listed ? [] : [{ value, label: t.deviceMissing }]),
        ...(devices ?? []).map((device, i) => ({
          value: device.deviceId,
          label: device.label || t.device(i + 1)
        }))
      ]}
      onChange={onChange}
    />
  )
}
