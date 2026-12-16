import { isLang, LANGUAGES } from '../../../../shared/i18n'
import type { PiperVoiceModelInfo } from '../../../../shared/ipc'
import type { AccountControls } from '../../hooks/useAccountSettings'
import { useDeviceSettings } from '../../hooks/useDeviceSettings'
import { useLang, useText } from '../../hooks/useText'
import { saveDeviceSettings } from '../../utils/deviceSettings'
import { languagePatch } from '../../utils/voices'
import { Section, SelectRow, SwitchRow } from './controls'

export function GeneralTab({
  account,
  voices,
  windowControls
}: {
  account: AccountControls | null
  /** null while they are not known. */
  voices: PiperVoiceModelInfo[] | null
  windowControls: boolean
}): React.JSX.Element {
  const t = useText().settings.general
  const shown = useLang()
  const device = useDeviceSettings()
  return (
    <>
      {account && (
        <Section>
          <SelectRow
            label={t.language}
            hint={t.languageHint}
            error={account.errors.language}
            value={isLang(account.value.language) ? account.value.language : shown}
            options={LANGUAGES.map(({ id, name }) => ({ value: id, label: name, lang: id }))}
            onChange={(next) => {
              if (isLang(next))
                void account.save(languagePatch(next, account.value.ttsVoiceId, voices))
            }}
          />
        </Section>
      )}
      {windowControls && (
        <Section title={t.window}>
          <SwitchRow
            label={t.alwaysOnTop}
            hint={t.alwaysOnTopHint}
            checked={device.alwaysOnTop}
            onChange={(alwaysOnTop) => saveDeviceSettings({ alwaysOnTop })}
          />
        </Section>
      )}
    </>
  )
}
