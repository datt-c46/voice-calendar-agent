import { TEXT_SIZES } from '../../../../shared/ipc'
import { useDeviceSettings } from '../../hooks/useDeviceSettings'
import { useText } from '../../hooks/useText'
import {
  resetLook,
  saveDeviceSettings,
  THEMES,
  type DeviceSettings
} from '../../utils/deviceSettings'
import { ActionRow } from './actions'
import './appearance.css'
import { BackdropRow } from './BackdropRow'
import { ChoiceRow, Section, SliderRow, SwitchRow, type RowTexts } from './controls'
import { LookPreview } from './LookPreview'
import { PaletteRow } from './PaletteRow'

type Percent = 'backdropBlur' | 'backdropStrength' | 'boxGlass' | 'messageGlass'

/** One of the settings that are a share of the most there can be. */
function PercentRow({
  of,
  min = 0,
  ...texts
}: RowTexts & { of: Percent; min?: number }): React.JSX.Element {
  const { [of]: value } = useDeviceSettings()
  return (
    <SliderRow
      {...texts}
      value={value}
      min={min}
      max={100}
      step={5}
      display={`${value}%`}
      onChange={(next) => saveDeviceSettings({ [of]: next } as Pick<DeviceSettings, Percent>)}
    />
  )
}

export function AppearanceTab(): React.JSX.Element {
  const t = useText().settings.appearance
  const device = useDeviceSettings()
  return (
    <>
      <LookPreview />
      <Section title={t.colours}>
        <ChoiceRow
          label={t.theme}
          spot="theme"
          value={device.theme}
          options={THEMES.map((value) => ({ value, label: t.themes[value] }))}
          onChange={(theme) => saveDeviceSettings({ theme })}
        />
        <PaletteRow />
      </Section>
      <Section title={t.backdrop}>
        <BackdropRow />
        {device.backdrop !== 'none' && (
          <>
            <PercentRow of="backdropBlur" label={t.blur} />
            <PercentRow of="backdropStrength" label={t.strength} min={10} />
            <PercentRow of="boxGlass" label={t.boxGlass} />
            <PercentRow of="messageGlass" label={t.messageGlass} hint={t.glassHint} />
          </>
        )}
      </Section>
      <Section title={t.display}>
        <ChoiceRow
          label={t.textSize}
          value={device.textSize}
          options={TEXT_SIZES.map((value) => ({ value, label: t.textSizes[value] }))}
          onChange={(textSize) => saveDeviceSettings({ textSize })}
        />
        <SwitchRow
          label={t.animations}
          checked={device.animations}
          onChange={(animations) => saveDeviceSettings({ animations })}
        />
        <ActionRow
          label={t.reset}
          hint={device.pictureId ? t.resetHint : undefined}
          button={t.resetRun}
          onRun={async () => {
            resetLook()
            return { ok: true, text: t.resetDone }
          }}
        />
      </Section>
    </>
  )
}
