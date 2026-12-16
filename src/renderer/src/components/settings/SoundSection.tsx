import { useDeviceSettings } from '../../hooks/useDeviceSettings'
import { useText } from '../../hooks/useText'
import { SOUND_GROUPS, type SoundGroup } from '../../sounds/effects'
import { previewSound } from '../../sounds/player'
import { saveDeviceSettings } from '../../utils/deviceSettings'
import { PlayIcon } from '../icons'
import { Section, SliderRow, SwitchRow } from './controls'

const GROUPS = Object.keys(SOUND_GROUPS) as SoundGroup[]

/** The short sounds of the app: how loud, which of them, and each one to listen to. */
export function SoundSection(): React.JSX.Element {
  const t = useText().settings.speech.sounds
  const device = useDeviceSettings()
  const percent = Math.round(device.soundVolume * 100)
  return (
    <Section title={t.title} about={t.about}>
      <SliderRow
        label={t.volume}
        min={0}
        max={100}
        step={5}
        value={percent}
        display={`${percent}%`}
        onChange={(value) => saveDeviceSettings({ soundVolume: value / 100 })}
      />
      {GROUPS.map((group) => (
        <SwitchRow
          key={group}
          label={t.groups[group]}
          checked={device[group]}
          onChange={(on) => saveDeviceSettings({ [group]: on })}
          below={
            <div className="sound-chips">
              {SOUND_GROUPS[group].map((name) => (
                <button
                  key={name}
                  type="button"
                  className="sound-chip"
                  aria-label={t.listen(t.names[name])}
                  onClick={() => previewSound(name)}
                >
                  <PlayIcon size={13} />
                  {t.names[name]}
                </button>
              ))}
            </div>
          }
        />
      ))}
    </Section>
  )
}
