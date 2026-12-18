import { useState } from 'react'
import type { Lang, TtsFallback } from '../../../../shared/backend'
import { parseIpcError } from '../../../../shared/errors'
import { isLang } from '../../../../shared/i18n'
import type { PiperVoiceModelInfo } from '../../../../shared/ipc'
import type { AccountControls } from '../../hooks/useAccountSettings'
import { useDeviceSettings } from '../../hooks/useDeviceSettings'
import type { LoadState } from '../../hooks/useLoad'
import { useLang, useText } from '../../hooks/useText'
import { useTextToSpeech } from '../../hooks/useTextToSpeech'
import { defaultTtsService } from '../../services/tts/ttsService'
import { saveDeviceSettings, SPEAK_MODES, SPEECH_RATE } from '../../utils/deviceSettings'
import {
  enginePatch,
  engineOf,
  geminiState,
  TTS_ENGINES,
  voiceName,
  voicesOfEngine,
  type TtsEngine
} from '../../utils/voices'
import { Button, ChoiceRow, OutcomeText, Row, Section, SelectRow, SliderRow } from './controls'
import { DeviceRow } from './DeviceRow'
import { SoundSection } from './SoundSection'
import type { SettingsTab } from './TabIcon'

interface SpeechTabProps {
  account: AccountControls | null
  voices: LoadState<PiperVoiceModelInfo[]>
  /** The user has saved a Gemini key; null until that is known. */
  hasGeminiKey: boolean | null
  onReloadVoices: () => void
  /** Shows another tab of the settings. */
  onOpenTab: (tab: SettingsTab) => void
}

export function SpeechTab({
  account,
  voices,
  hasGeminiKey,
  onReloadVoices,
  onOpenTab
}: SpeechTabProps): React.JSX.Element {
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
        {account && (
          <>
            <EngineRow
              account={account}
              voices={voices}
              hasGeminiKey={hasGeminiKey}
              onAddKey={() => onOpenTab('ai')}
            />
            <VoiceRow account={account} voices={voices} onReload={onReloadVoices} />
          </>
        )}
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

/**
 * What reads the answers aloud: Piper, the server's own voices, until the user picks Gemini, which needs their own key.
 * The saved voice is the choice, so a key alone changes nothing.
 */
function EngineRow({
  account,
  voices,
  hasGeminiKey,
  onAddKey
}: {
  account: AccountControls
  voices: LoadState<PiperVoiceModelInfo[]>
  hasGeminiKey: boolean | null
  onAddKey: () => void
}): React.JSX.Element {
  const t = useText().settings.speech.engine
  const list = voices.status === 'ready' ? voices.value : null
  const chosen = engineOf(account.value.ttsVoiceId)
  const gemini = geminiState(hasGeminiKey, list)
  // A list that is not there yet says nothing against the server's own voices.
  const piper = list === null || list.some((voice) => engineOf(voice.id) === 'piper')
  const usable: Record<TtsEngine, boolean> = { piper, gemini: gemini === 'ready' }

  function hint(): string | undefined {
    const notes: string[] = piper ? [] : [t.noPiper]
    if (chosen === 'gemini')
      notes.push(hasGeminiKey === false ? t.chosenNoKey : gemini === 'off' ? t.off : t.toGoogle)
    else if (gemini === 'no-key') notes.push(t.noKey)
    else if (gemini === 'off') notes.push(t.off)
    return notes.join(' ') || undefined
  }

  async function choose(engine: TtsEngine): Promise<void> {
    const patch = enginePatch(engine, list ?? [])
    // Whether the server has a voice for this user can change with it, so the app asks again.
    if (patch && (await account.save(patch))) void defaultTtsService.reinitialize()
  }

  return (
    <ChoiceRow
      spot="reader"
      label={t.label}
      hint={hint()}
      value={chosen}
      options={TTS_ENGINES.map((engine) => ({
        value: engine,
        label: t.names[engine],
        about: t.about[engine],
        // The one in use stays as it is, whatever the server offers now.
        disabled: engine !== chosen && !usable[engine]
      }))}
      onChange={(engine) => void choose(engine)}
      below={hasGeminiKey === false && <Button onClick={onAddKey}>{t.addKey}</Button>}
    />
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
  const engine = engineOf(chosen)
  // The other engine's voices come with choosing it.
  const choices = voices.status === 'ready' ? voicesOfEngine(voices.value, engine, language) : []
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
        // No saved voice is Piper's default one.
        ...(engine === 'piper' ? [{ value: '', label: t.defaultVoice }] : []),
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
  /** The language and the voice of the last try. */
  const [triedWith, setTriedWith] = useState<{ language: Lang; voice: string | null } | null>(null)
  const [spoken, setSpoken] = useState<{ voiceId: string; fallback?: TtsFallback } | null>(null)
  const tried = triedWith !== null
  // A try in another language, or with another voice or reader, says nothing about this one.
  if (tried && (triedWith.language !== language || triedWith.voice !== chosen)) {
    setTriedWith(null)
    setSpoken(null)
  }

  function preview(): void {
    setTriedWith({ language, voice: chosen })
    setSpoken(null)
    void tts.speak(t.sample, { onVoice: (voiceId, fallback) => setSpoken({ voiceId, fallback }) })
  }

  /** Which engine read it; why Piper did, when it stood in for Gemini. */
  function notice(): string {
    if (tts.providerId === 'web-speech') return t.systemVoice
    if (spoken === null) return ''
    if (spoken.fallback) return t.fallback[spoken.fallback]
    if (chosen !== null && spoken.voiceId !== chosen) return t.otherVoice
    return t.engine.spokeBy(t.engine.names[engineOf(spoken.voiceId)])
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
