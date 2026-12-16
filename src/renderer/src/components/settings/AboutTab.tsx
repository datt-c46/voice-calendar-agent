import { describeError } from '../../../../shared/errors'
import type { AppInfoDTO, ServerCheckDTO } from '../../../../shared/ipc'
import { useLoad } from '../../hooks/useLoad'
import { useText } from '../../hooks/useText'
import type { WakePhrase } from '../../hooks/useWakePhrase'
import { deletePictures } from '../../look/pictureStore'
import { resetDeviceSettings } from '../../utils/deviceSettings'
import { resetWakePhrases } from '../../utils/preferences'
import { ConfirmRow } from './actions'
import { Button, Row, Section } from './controls'

const checkServer = (): Promise<ServerCheckDTO> => window.api.checkServer()

export function AboutTab({
  info,
  wake
}: {
  info: AppInfoDTO | null
  wake: WakePhrase
}): React.JSX.Element {
  const messages = useText()
  const t = messages.settings.about
  const { state: server, retry } = useLoad(checkServer)

  function connection(): string {
    if (server.status === 'loading') return t.checking
    if (server.status === 'error') return describeError('BACKEND_UNREACHABLE')
    return server.value.reachable
      ? t.online(server.value.latencyMs)
      : describeError(server.value.code)
  }

  function localSpeech(): string | undefined {
    if (wake.available === null) return undefined
    return wake.available ? t.installed : messages.wake.notInstalled
  }

  return (
    <Section title={t.app}>
      <Row id="about-version" label={t.version}>
        {info?.version}
      </Row>
      <Row id="about-server" label={t.server}>
        {info?.serverUrl}
      </Row>
      <Row id="about-connection" label={t.connection} hint={connection()}>
        <Button busy={server.status === 'loading'} onClick={retry}>
          {t.check}
        </Button>
      </Row>
      <Row id="about-local-speech" label={t.localSpeech} hint={localSpeech()} />
      <ConfirmRow
        label={t.reset}
        hint={t.resetHint}
        button={t.resetRun}
        question={t.resetText}
        confirm={t.resetRun}
        onConfirm={async () => {
          resetDeviceSettings()
          resetWakePhrases()
          await deletePictures()
          return { ok: true, text: t.resetDone }
        }}
      />
    </Section>
  )
}
