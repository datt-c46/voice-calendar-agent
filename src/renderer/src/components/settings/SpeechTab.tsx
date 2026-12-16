import { useState } from 'react'
import type { Lang } from '../../../../shared/backend'
import { parseIpcError } from '../../../../shared/errors'
import { isLang } from '../../../../shared/i18n'
import type { PiperVoiceModelInfo } from '../../../../shared/ipc'
import type { AccountControls } from '../../hooks/useAccountSettings'
import { useDeviceSettings } from '../../hooks/useDeviceSettings'
import type { LoadState } from '../../hooks/useLoad'
import { useLang, useText } from '../../hooks/useText'
import { useTextToSpeech } from '../../hooks/useTextToSpeech'
import { saveDeviceSettings, SPEAK_MODES, SPEECH_RATE } from '../../utils/deviceSettings'
import { voiceName, voicesFor } from '../../utils/voices'
import { Button, OutcomeText, Row, Section, SelectRow, SliderRow } from './controls'
import { DeviceRow } from './DeviceRow'
import { SoundSection } from './SoundSection'

interface SpeechTabProps {
  account: AccountControls | null
  voices: LoadState<PiperVoiceModelInfo[]>
  onReloadVoices: () => void
}

export function SpeechTab({ account, voices, onReloadVoices }: SpeechTabProps): React.JSX.Element {
  const { locale, settings } = useText()
  const t = settings.speech
  const device = useDeviceSettings()
  const tts = useTextToSpeech()
  return (
    <>
      <Section title={t.answers}>
        <SelectRow
          label={t.speak}
          value={device.speak}
          options={SPEAK_MODES.map((value) => ({ value, label: t.speakModes[value] }))}
          onChange={(value) => {
            const speak = SPEAK_MODES.find((mode) => mode === value)
            if (speak) saveDeviceSettings({ speak })
          }}
        />
      </Section>
      <Section title={t.voiceTitle}>
        {account && <VoiceRow account={account} voices={voices} onReload={onReloadVoices} />}
        <SliderRow
          label={t.rate}
          {...SPEECH_RATE}
          value={device.speechRate}
          display={`${device.speechRate.toLocaleString(locale, { minimumFractionDigits: 2 })}×`}
          onChange={(speechRate) => saveDeviceSettings({ speechRate })}
        />
        <SliderRow
          label={t.volume}
          min={0}
          max={100}
          step={5}
          value={Math.round(device.speechVolume * 100)}
          display={`${Math.round(device.speechVolume * 100)}%`}
          onChange={(percent) => saveDeviceSettings({ speechVolume: percent / 100 })}
        />
        <DeviceRow
          label={t.speaker}
          hint={tts.providerId === 'web-speech' ? t.speakerHint : undefined}
          kind="audiooutput"
          value={device.speakerId}
          onChange={(speakerId) => saveDeviceSettings({ speakerId })}
        />
        <PreviewRow tts={tts} chosen={account?.value.ttsVoiceId ?? null} saving={account?.saving} />
      </Section>
      <SoundSection />
    </>
  )
}

function VoiceRow({
  account,
  voices,
  onReload
}: {
  account: AccountControls
  voices: LoadState<PiperVoiceModelInfo[]>
  onReload: () => void
}): React.JSX.Element {
  const t = useText().settings.speech
  const shown = useLang()
  const language = isLang(account.value.language) ? account.value.language : shown
  const chosen = account.value.ttsVoiceId
  const choices = voices.status === 'ready' ? voicesFor(voices.value, language) : []
  const listed = chosen === null || choices.some((voice) => voice.id === chosen)

  function hint(): string | undefined {
    if (voices.status === 'loading') return t.voicesLoading
    if (voices.status === 'error') return t.voicesFailed
    if (choices.length === 0) return t.voicesNone
    return listed ? undefined : t.voiceMissing
  }

  return (
    <SelectRow
      label={t.voice}
      hint={hint()}
      error={account.errors.ttsVoiceId}
      value={chosen ?? ''}
      options={[
        { value: '', label: t.defaultVoice },
        ...(listed ? [] : [{ value: chosen, label: t.savedVoice(chosen) }]),
        ...choices.map((voice) => ({ value: voice.id, label: voiceName(voice, language) }))
      ]}
      onChange={(id) => void account.save({ ttsVoiceId: id || null })}
      below={
        voices.status !== 'loading' &&
        choices.length === 0 && <Button onClick={onReload}>{t.voicesReload}</Button>
      }
    />
  )
}

/** Reads a sentence the way answers are read: the saved voice on the server, the sound as chosen on this machine. */
function PreviewRow({
  tts,
  chosen,
  saving = false
}: {
  tts: ReturnType<typeof useTextToSpeech>
  chosen: string | null
  /** The chosen voice is still on its way to the server. */
  saving?: boolean
}): React.JSX.Element {
  const t = useText().settings.speech
  const language = useLang()
  const [triedIn, setTriedIn] = useState<Lang | null>(null)
  const [spokenBy, setSpokenBy] = useState<string | null>(null)
  const tried = triedIn !== null
  // A try in another language says nothing about this one.
  if (tried && triedIn !== language) setTriedIn(null)

  function preview(): void {
    setTriedIn(language)
    setSpokenBy(null)
    void tts.speak(t.sample, { onVoice: setSpokenBy })
  }

  function notice(): string {
    if (tts.providerId === 'web-speech') return t.systemVoice
    return spokenBy !== null && chosen !== null && spokenBy !== chosen ? t.otherVoice : ''
  }

  const failed = tried && tts.error !== null
  return (
    <Row
      label={t.preview}
      hint={t.previewHint}
      id="speech-preview"
      below={
        <OutcomeText
          outcome={
            failed
              ? { ok: false, text: t.previewFailed(parseIpcError(tts.error).message) }
              : tried
                ? { ok: true, text: notice() }
                : null
          }
        />
      }
    >
      {tts.isSpeaking ? (
        <Button onClick={tts.stop}>{t.stopPreview}</Button>
      ) : (
        <Button busy={saving} onClick={preview}>
          {t.preview}
        </Button>
      )}
    </Row>
  )
}
