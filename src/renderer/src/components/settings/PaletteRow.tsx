import { useId, type CSSProperties } from 'react'
import { useTheme } from '../../hooks/useAppearance'
import { useDeviceSettings } from '../../hooks/useDeviceSettings'
import { useText } from '../../hooks/useText'
import { hueOf } from '../../look/look'
import { PALETTE_IDS, paletteVars } from '../../look/palettes'
import { saveDeviceSettings } from '../../utils/deviceSettings'
import { Row } from './controls'

/** The colours of the app, each choice shown in its own; the user's own one comes with a slider for its hue. */
export function PaletteRow(): React.JSX.Element {
  const t = useText().settings.appearance
  const device = useDeviceSettings()
  const { theme } = useTheme()
  const id = useId()
  const choices = [
    ...PALETTE_IDS,
    ...(device.backdrop === 'none' ? [] : (['picture'] as const)),
    'own' as const
  ]
  return (
    <Row
      label={t.palette}
      id={id}
      below={
        <>
          <div className="look-swatches" role="radiogroup" aria-labelledby={`${id}-label`}>
            {choices.map((palette) => (
              <label
                key={palette}
                className="look-swatch"
                data-palette={palette}
                style={paletteVars(hueOf({ ...device, palette }, theme)) as CSSProperties}
              >
                <input
                  type="radio"
                  name={id}
                  value={palette}
                  checked={palette === device.palette}
                  onChange={() => saveDeviceSettings({ palette })}
                />
                <i aria-hidden="true" />
                <span>{t.palettes[palette]}</span>
              </label>
            ))}
          </div>
          {device.palette === 'own' && (
            <label className="look-hue">
              <span>{t.hue}</span>
              <input
                type="range"
                min={0}
                max={359}
                value={device.hue}
                aria-valuetext={`${device.hue}°`}
                onChange={(event) => saveDeviceSettings({ hue: Number(event.target.value) })}
              />
            </label>
          )}
        </>
      }
    />
  )
}
