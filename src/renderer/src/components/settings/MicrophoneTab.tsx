import { useEffect } from 'react'
import { SHORTCUTS } from '../../../../shared/ipc'
import { useDeviceSettings } from '../../hooks/useDeviceSettings'
import { useMicrophone } from '../../hooks/useMicrophone'
import { useText } from '../../hooks/useText'
import type { WakePhrase } from '../../hooks/useWakePhrase'
import { AWAKE_SECONDS, saveDeviceSettings, type DeviceSettings } from '../../utils/deviceSettings'
import { Button, OutcomeText, Row, Section, SelectRow, SwitchRow } from './controls'
import { DeviceRow } from './DeviceRow'
import { WakePhraseRow } from './WakePhraseRow'

interface MicrophoneTabProps {
  wake: WakePhrase
  windowControls: boolean
  /** False: another application already uses the chosen shortcut. */
  shortcutActive: boolean
}

const MODIFIER = navigator.userAgent.includes('Mac') ? '⌘' : 'Ctrl'
const shortcutName = (accelerator: string): string =>
  accelerator.replace('CommandOrControl', MODIFIER).split('+').join(' + ')

export function MicrophoneTab(props: MicrophoneTabProps): React.JSX.Element {
  return (
    <>
      <InputSection />
      <WakeSection {...props} />
    </>
  )
}

function InputSection(): React.JSX.Element {
  const t = useText().settings.microphone
  const device = useDeviceSettings()
  const { status, audioLevel, error, start, stop } = useMicrophone()
  const testing = status === 'requesting' || status === 'listening'
  const level = Math.round(audioLevel * 100)

  // Leaving the tab ends the test.
  useEffect(() => stop, [stop])

  /** A running test goes on with the new setting. */
  function change(changes: Partial<DeviceSettings>): void {
    saveDeviceSettings(changes)
    if (!testing) return
    stop()
    void start()
  }

  return (
    <Section title={t.input}>
      <DeviceRow
        label={t.device}
        kind="audioinput"
        value={device.microphoneId}
        onChange={(microphoneId) => change({ microphoneId })}
      />
      <Row
        label={t.test}
        hint={t.testHint}
        id="microphone-test"
        below={
          <>
            {testing && (
              <div
                className="settings-meter"
                role="meter"
                aria-label={t.level}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={level}
              >
                <span style={{ width: `${level}%` }} />
              </div>
            )}
            <OutcomeText
              outcome={status === 'error' && error ? { ok: false, text: error } : null}
            />
          </>
        }
      >
        <Button
          aria-describedby="microphone-test-hint"
          onClick={() => (testing ? stop() : void start())}
        >
          {testing ? t.stopTest : t.test}
        </Button>
      </Row>
      <SwitchRow
        label={t.noiseSuppression}
        checked={device.noiseSuppression}
        onChange={(noiseSuppression) => change({ noiseSuppression })}
      />
      <SwitchRow
        label={t.autoGain}
        checked={device.autoGain}
        onChange={(autoGain) => change({ autoGain })}
      />
    </Section>
  )
}

function WakeSection({
  wake,
  windowControls,
  shortcutActive
}: MicrophoneTabProps): React.JSX.Element {
  const messages = useText()
  const t = messages.settings.microphone
  const device = useDeviceSettings()
  const waits = device.wakeEnabled && wake.available === true
  return (
    <Section title={t.calling}>
      <SwitchRow
        label={t.wake}
        hint={wake.available === false ? messages.wake.notInstalled : t.wakeHint}
        checked={waits}
        disabled={wake.available !== true}
        onChange={(wakeEnabled) => saveDeviceSettings({ wakeEnabled })}
      />
      <WakePhraseRow saved={wake.phrase} />
      <SelectRow
        label={t.awake}
        hint={t.awakeHint}
        value={String(device.awakeSeconds)}
        options={AWAKE_SECONDS.map((seconds) => ({
          value: String(seconds),
          label: messages.duration(seconds)
        }))}
        disabled={!waits}
        onChange={(value) => {
          const awakeSeconds = AWAKE_SECONDS.find((seconds) => String(seconds) === value)
          if (awakeSeconds) saveDeviceSettings({ awakeSeconds })
        }}
      />
      <SwitchRow
        label={t.chimes}
        checked={device.chimes}
        disabled={!waits}
        onChange={(chimes) => saveDeviceSettings({ chimes })}
      />
      {windowControls && (
        <SelectRow
          label={t.shortcut}
          hint={t.shortcutHint}
          error={shortcutActive ? undefined : t.shortcutTaken}
          value={device.shortcut ?? ''}
          options={[
            { value: '', label: t.shortcutNone },
            ...SHORTCUTS.map((value) => ({ value, label: shortcutName(value) }))
          ]}
          onChange={(value) =>
            saveDeviceSettings({ shortcut: SHORTCUTS.find((known) => known === value) ?? null })
          }
        />
      )}
    </Section>
  )
}
