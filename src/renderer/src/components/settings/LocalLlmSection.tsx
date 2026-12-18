import { useId } from 'react'
import type { LocalLlmStatusDTO } from '../../../../shared/ipc'
import { localModelFits, type LocalModelFit } from '../../../../shared/localModels'
import { useLocalHardware } from '../../hooks/useLocalHardware'
import type { LocalLlmControl } from '../../hooks/useLocalLlm'
import { useText } from '../../hooks/useText'
import { ActionRow, ConfirmRow } from './actions'
import { Button, Row, Section } from './controls'
import { FitLabel, OLLAMA_PAGE } from './LocalGuide'

/**
 * The small language models for this computer: download one, use it, try it, delete it. Each says how well it suits
 * this computer once that is known.
 */
export function LocalLlmSection({ local }: { local: LocalLlmControl }): React.JSX.Element | null {
  const { locale, settings } = useText()
  const t = settings.ai.local
  const { models, chosen } = local
  const { hardware, loading } = useLocalHardware()
  if (!models) return null
  const fits = loading ? null : localModelFits(hardware, models)

  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  const size = (bytes: number): string => `${number.format(bytes / 1e9)} GB`
  const installed = models.filter(({ state }) => state === 'installed')
  const tried = installed.find((model) => model === chosen) ?? installed[0]

  return (
    <Section title={t.title} about={t.summary}>
      {models.some(({ state }) => state === 'no-runtime') && (
        <Row id="ollama" label="Ollama" hint={t.noRuntime}>
          <a className="btn settings-btn" href={OLLAMA_PAGE} target="_blank" rel="noreferrer">
            {t.getRuntime}
          </a>
        </Row>
      )}
      {models.map((model) =>
        model.state === 'installed' ? (
          <InstalledModel
            key={model.id}
            status={model}
            local={local}
            size={size}
            fit={fits?.[model.id] ?? null}
          />
        ) : (
          <NewModel
            key={model.id}
            status={model}
            local={local}
            size={size}
            fit={fits?.[model.id] ?? null}
          />
        )
      )}
      {tried && (
        <ActionRow
          // Another model: the last answer is not its own.
          key={`test ${tried.id}`}
          label={t.test(tried.model)}
          hint={t.testHint}
          button={t.testRun}
          progress={t.testing(tried.model)}
          onRun={async () => {
            const result = await local.test(tried.id)
            if (!result.ok) return { ok: false, text: t.testProblems[result.reason] }
            const seconds = number.format(result.milliseconds / 1000)
            return { ok: true, text: t.testOk(tried.model, seconds, result.reply) }
          }}
        />
      )}
    </Section>
  )
}

interface ModelProps {
  status: LocalLlmStatusDTO
  local: LocalLlmControl
  size: (bytes: number) => string
  /** How well it suits this computer; null while that is being found out. */
  fit: LocalModelFit | null
}

function InstalledModel({ status, local, size, fit }: ModelProps): React.JSX.Element {
  const t = useText().settings.ai.local
  const { id, model, bytes, memory = 'empty' } = status
  const inUse = local.inUse && local.chosen?.id === id
  return (
    <ConfirmRow
      label={model}
      hint={inUse ? t.memory[memory] : `${t.off} ${t.models[id]}`}
      on={inUse}
      note={inUse ? t.on : undefined}
      controls={
        <>
          {fit && <FitLabel fit={fit} />}
          {!inUse && (
            <Button kind="primary" aria-label={t.useModel(model)} onClick={() => local.use(id)}>
              {t.use}
            </Button>
          )}
        </>
      }
      button={t.removeButton}
      question={t.removeHint(model, size(bytes))}
      confirm={t.removeButton}
      onConfirm={async () =>
        (await local.remove(id)) ? null : { ok: false, text: t.removeFailed }
      }
    />
  )
}

function NewModel({ status, local, size, fit }: ModelProps): React.JSX.Element {
  const t = useText().settings.ai.local
  const id = useId()
  const { state, model, bytes, problem, runtimeBytes = 0 } = status
  const percent = status.percent ?? 0
  const loading = state === 'downloading'
  const about = runtimeBytes
    ? `${t.about(size(bytes), t.models[status.id])} ${t.withRuntime(size(runtimeBytes))}`
    : t.about(size(bytes), t.models[status.id])
  // The whole download, Ollama included when it comes first.
  const total = bytes + runtimeBytes
  // While another one answers, this one waits until it is chosen.
  const afterwards = local.inUse ? t.progressHintOther : t.progressHint

  return (
    <Row
      label={model}
      hint={
        loading
          ? runtimeBytes
            ? `${afterwards} ${t.withRuntime(size(runtimeBytes))}`
            : afterwards
          : about
      }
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
              {t.progress(percent, size((total * percent) / 100), size(total))}
            </p>
          </>
        )
      }
    >
      {(fit || state !== 'no-runtime') && (
        <>
          {fit && <FitLabel fit={fit} id={`${id}-fit`} />}
          {state !== 'no-runtime' && (
            <Button
              kind={loading ? undefined : 'primary'}
              aria-describedby={fit ? `${id}-label ${id}-fit` : `${id}-label`}
              onClick={() =>
                void (loading ? local.cancelDownload(status.id) : local.download(status.id))
              }
            >
              {loading ? t.cancelDownload : t.download}
            </Button>
          )}
        </>
      )}
    </Row>
  )
}
