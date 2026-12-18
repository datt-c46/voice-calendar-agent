import { useId, useRef } from 'react'
import type { Messages } from '../../../../shared/i18n'
import {
  LOCAL_MODELS,
  localAdvice,
  type GpuVendor,
  type LocalHardware,
  type LocalModelFit,
  type LocalModelId
} from '../../../../shared/localModels'
import type { LocalLlmControl } from '../../hooks/useLocalLlm'
import { useLocalHardware } from '../../hooks/useLocalHardware'
import { useText } from '../../hooks/useText'
import { CheckIcon, ClockIcon, ComputerIcon, CrossIcon, QuestionIcon } from '../icons'
import { Button } from './controls'
import './local-guide.css'

/** Where to get Ollama, the free program that runs the models, by hand. */
export const OLLAMA_PAGE = 'https://ollama.com/download'

/** Brand names, the same in every language; a card of another maker is shown without one. */
const GPU_BRANDS: Record<GpuVendor, string | null> = {
  nvidia: 'NVIDIA',
  amd: 'AMD',
  intel: 'Intel',
  apple: 'Apple',
  other: null
}

const FIT_ICONS: Record<LocalModelFit, (props: { size?: number }) => React.JSX.Element> = {
  good: CheckIcon,
  slow: ClockIcon,
  'too-weak': CrossIcon,
  'no-room': CrossIcon,
  unknown: QuestionIcon
}

type HardwareTexts = Messages['settings']['ai']['hardware']

interface Sizes {
  /** RAM and graphics memory, as the system shows them: 8 GB, 16 GB. */
  memory: (bytes: number) => string
  /** Disk space, counted like the sizes of the models. */
  disk: (bytes: number) => string
}

function sizes(locale: string): Sizes {
  const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
  const tenth = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  return {
    memory: (bytes) => {
      const gib = bytes / 2 ** 30
      return `${(gib < 4 ? tenth : whole).format(gib)} GB`
    },
    disk: (bytes) => `${(bytes < 10e9 ? tenth : whole).format(bytes / 1e9)} GB`
  }
}

function gpuText({ gpu, gpuRead }: LocalHardware, t: HardwareTexts, size: Sizes): string {
  if (!gpu) return gpuRead === false ? t.gpuUnknown : t.noGpu
  const memory = gpu.unified
    ? t.gpuShared
    : gpu.memoryBytes === null
      ? t.gpuMemoryUnknown
      : size.memory(gpu.memoryBytes)
  const name = gpu.name ?? GPU_BRANDS[gpu.vendor]
  return name ? t.gpu(name, memory) : t.someGpu(memory)
}

/** RAM, processor threads, graphics card and free disk in one sentence; what could not be read says so. */
function machineText(hw: LocalHardware, t: HardwareTexts, size: Sizes): string {
  return t.machine(
    hw.totalRamBytes === null ? t.unknown : size.memory(hw.totalRamBytes),
    hw.cpuThreads === null ? t.unknown : t.threads(String(hw.cpuThreads)),
    gpuText(hw, t, size),
    hw.freeDiskBytes === null ? t.unknown : size.disk(hw.freeDiskBytes)
  )
}

/** How well a model suits this computer: in words, and with a sign and a colour as well. */
export function FitLabel({ fit, id }: { fit: LocalModelFit; id?: string }): React.JSX.Element {
  const t = useText().settings.ai.hardware
  const Icon = FIT_ICONS[fit]
  return (
    <span className="local-fit" data-fit={fit} id={id}>
      <Icon size={12} />
      <span className="sr-only">{`${t.fitFor} `}</span>
      {t.fit[fit]}
    </span>
  )
}

/**
 * The models for this computer, in the guide to choosing the AI: what the computer has, the model to take with the
 * button that gets it, what stands in the way, and how well every model suits it. `onUseCloud`: back to the online one.
 */
export function LocalGuide({
  local,
  onUseCloud
}: {
  local: LocalLlmControl
  onUseCloud: () => void
}): React.JSX.Element {
  const { locale, settings } = useText()
  const t = settings.ai.hardware
  const { hardware, loading } = useLocalHardware()
  const size = sizes(locale)
  const advice = localAdvice(hardware, local.models)
  const { recommended, fits } = advice
  const noRuntime = local.models?.some(({ state }) => state === 'no-runtime') ?? false
  const free = hardware?.freeDiskBytes ?? null

  return (
    <div className="local-guide">
      <p className="local-guide-machine" role="status">
        {loading ? t.checking : hardware ? machineText(hardware, t, size) : t.failed}
      </p>
      {!loading && (
        <>
          {advice.tooWeak && (
            <div className="notice notice-warn local-guide-notice">
              <p>{t.tooWeak}</p>
              <Button onClick={onUseCloud}>{t.useCloud}</Button>
            </div>
          )}
          {advice.roomNeeded !== null && free !== null && (
            <p className="notice notice-warn">
              {t.noRoom(size.disk(free), size.disk(advice.roomNeeded))}
            </p>
          )}
          {noRuntime && !advice.tooWeak && (
            <div className="notice notice-warn local-guide-notice">
              <p>{t.noRuntime}</p>
              <a className="btn settings-btn" href={OLLAMA_PAGE} target="_blank" rel="noreferrer">
                {settings.ai.local.getRuntime}
              </a>
            </div>
          )}
          {recommended && <Pick id={recommended} fit={fits[recommended]} local={local} />}
          {advice.slow && <p className="notice notice-warn">{t.slow}</p>}
          <ul className="local-guide-fits" aria-label={t.fits}>
            {LOCAL_MODELS.map(({ id, name, bytes }) => (
              <li key={id} data-model-id={id}>
                <span className="local-guide-fits-name">{name}</span>
                <span className="local-guide-fits-size">{size.disk(bytes)}</span>
                <FitLabel fit={fits[id]} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

/** The model to take, and what can be done with it now: download it, use it, or wait for it. */
function Pick({
  id,
  fit,
  local
}: {
  id: LocalModelId
  fit: LocalModelFit
  local: LocalLlmControl
}): React.JSX.Element {
  const { locale, settings } = useText()
  const t = settings.ai.hardware
  const own = settings.ai.local
  const labelId = useId()
  /** The keyboard stays here when the button it was on goes away with its use. */
  const group = useRef<HTMLDivElement>(null)
  const size = sizes(locale)
  const model = LOCAL_MODELS.find((one) => one.id === id) ?? LOCAL_MODELS[0]
  const status = local.models?.find((one) => one.id === id) ?? null
  const inUse = local.inUse && local.chosen?.id === id

  let note: string | null = null
  let action: React.JSX.Element | null = null
  if (status?.state === 'not-installed') {
    if (status.runtimeBytes) note = own.withRuntime(size.disk(status.runtimeBytes))
    action = (
      <Button
        kind="primary"
        aria-describedby={labelId}
        onClick={() => {
          group.current?.focus()
          void local.download(id)
        }}
      >
        {own.download}
      </Button>
    )
  } else if (status?.state === 'downloading') {
    // A download that has started is all it takes: it goes on with Settings closed, and the list of models below
    // shows how far it is and can stop it.
    const after = local.inUse ? own.progressHintOther : own.progressHint
    note = `${t.downloading(model.name, status.percent ?? 0)} ${after}`
  } else if (status?.state === 'installed') {
    note = inUse ? t.inUse(model.name) : t.installed(model.name)
    if (!inUse)
      action = (
        <Button
          kind="primary"
          aria-label={own.useModel(model.name)}
          onClick={() => {
            group.current?.focus()
            local.use(id)
          }}
        >
          {own.use}
        </Button>
      )
  }

  return (
    <div
      ref={group}
      className="local-guide-pick"
      role="group"
      tabIndex={-1}
      aria-labelledby={`${labelId}-title ${labelId}`}
      aria-describedby={note ? `${labelId}-note` : undefined}
      data-model-id={id}
      data-state={inUse ? 'in-use' : (status?.state ?? 'unknown')}
    >
      <span className="local-guide-pick-icon">
        <ComputerIcon size={22} />
      </span>
      <div className="local-guide-pick-text">
        <span id={`${labelId}-title`} className="local-guide-pick-title">
          {t.recommended}
        </span>
        <span id={labelId} className="local-guide-pick-model">
          {model.name}
        </span>
        <span className="local-guide-pick-about">
          {size.disk(model.bytes)}
          <FitLabel fit={fit} />
        </span>
        <span className="local-guide-pick-hint">{own.models[id]}</span>
        {note && (
          <p id={`${labelId}-note`} className="local-guide-pick-note">
            {note}
          </p>
        )}
        {status?.problem && <p className="settings-error">{own.problems[status.problem]}</p>}
      </div>
      {action && <div className="local-guide-pick-action">{action}</div>}
    </div>
  )
}
