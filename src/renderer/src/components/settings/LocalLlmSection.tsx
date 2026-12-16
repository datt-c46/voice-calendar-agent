import { useId } from 'react'
import type { LocalLlmStatusDTO } from '../../../../shared/ipc'
import type { Outcome } from '../../hooks/useAction'
import type { LocalLlmControl } from '../../hooks/useLocalLlm'
import { useText } from '../../hooks/useText'
import { ActionRow, ConfirmRow } from './actions'
import { Button, Row, Section } from './controls'

const RUNTIME_PAGE = 'https://ollama.com/download'

/** The small language model on this computer: get it, try it, delete it. */
export function LocalLlmSection({ local }: { local: LocalLlmControl }): React.JSX.Element | null {
  const { locale, settings } = useText()
  const t = settings.ai.local
  const { status } = local
  if (!status) return null

  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  const size = (bytes: number): string => `${number.format(bytes / 1e9)} GB`
  const { model, memory = 'empty' } = status

  async function test(): Promise<Outcome> {
    const result = await local.test()
    if (!result.ok) return { ok: false, text: t.testProblems[result.reason] }
    return {
      ok: true,
      text: t.testOk(model, number.format(result.milliseconds / 1000), result.reply)
    }
  }

  return (
    <Section title={t.title} about={t.summary}>
      {status.state === 'installed' ? (
        <>
          <Row
            id="local-llm"
            label={model}
            hint={local.inUse ? t.memory[memory] : t.off}
            on={local.inUse}
            below={local.inUse && <p className="settings-hint">{t.on}</p>}
          />
          <ActionRow
            label={t.test}
            hint={t.testHint}
            button={t.testRun}
            progress={t.testing(model)}
            onRun={test}
          />
          <ConfirmRow
            label={t.remove}
            button={t.removeButton}
            question={t.removeHint(size(status.bytes))}
            confirm={t.removeButton}
            onConfirm={async () =>
              (await local.remove()) ? null : { ok: false, text: t.removeFailed }
            }
          />
        </>
      ) : (
        <GetModel status={status} local={local} size={size} />
      )}
    </Section>
  )
}

function GetModel({
  status,
  local,
  size
}: {
  status: LocalLlmStatusDTO
  local: LocalLlmControl
  size: (bytes: number) => string
}): React.JSX.Element {
  const t = useText().settings.ai.local
  const id = useId()
  const { state, model, bytes, problem } = status
  const percent = status.percent ?? 0
  const loading = state === 'downloading'

  return (
    <Row
      label={model}
      hint={loading ? t.progressHint : state === 'no-runtime' ? t.noRuntime : t.about(size(bytes))}
      error={problem && t.problems[problem]}
      id={id}
      below={
        loading && (
          <>
            <div
              className="settings-meter"
              role="progressbar"
              aria-labelledby={`${id}-label`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <span style={{ width: `${percent}%` }} />
            </div>
            <p className="settings-progress">
              {t.progress(percent, size((bytes * percent) / 100), size(bytes))}
            </p>
          </>
        )
      }
    >
      {state === 'no-runtime' ? (
        <a className="btn settings-btn" href={RUNTIME_PAGE} target="_blank" rel="noreferrer">
          {t.getRuntime}
        </a>
      ) : (
        <Button
          kind={loading ? undefined : 'primary'}
          aria-describedby={`${id}-label`}
          onClick={() => void (loading ? local.cancelDownload() : local.download())}
        >
          {loading ? t.cancelDownload : t.download}
        </Button>
      )}
    </Row>
  )
}
