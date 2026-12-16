import { useEffect, useState } from 'react'
import type { ModelInUse } from '../../../shared/backend'
import type { Messages } from '../../../shared/i18n'
import { useText } from '../hooks/useText'
import { playSound } from '../sounds/player'
import { isSameModel, type AnsweringModel } from '../utils/answeringModel'
import { ChatIcon, CloudIcon, ComputerIcon } from './icons'
import './model-badge.css'

const NOTICE_MS = 6000

const ICONS = { cloud: CloudIcon, local: ComputerIcon, none: ChatIcon } as const

type Texts = Messages['model']

function nameOf(model: AnsweringModel, t: Texts): string | null {
  if (model.kind === 'none') return null
  if (model.kind === 'local' && model.state === 'no-runtime') return t.noRuntime
  return model.name
}

function aboutOf(model: AnsweringModel, t: Texts): string {
  if (model.kind === 'none') return t.usesNone
  return model.kind === 'cloud' ? t.usesCloud(model.name) : t.usesLocal(model.name)
}

function switchedTo(model: AnsweringModel, t: Texts): string {
  if (model.kind === 'none') return t.toNone
  return model.kind === 'cloud' ? t.toCloud(model.name) : t.toLocal(model.name)
}

/**
 * Says at a glance which language model answers, an online one or the one on this computer, and tells for a moment when
 * that changes. `covered`: a dialog lies over it, so a change is told once that is closed.
 */
export function ModelBadge({
  model,
  covered,
  onOpen
}: {
  model: AnsweringModel
  covered: boolean
  onOpen: () => void
}): React.JSX.Element {
  const { model: t } = useText()
  const [seen, setSeen] = useState(model)
  const [switched, setSwitched] = useState<AnsweringModel | null>(null)
  if (!covered && !isSameModel(seen, model)) {
    setSeen(model)
    setSwitched(model)
  }

  useEffect(() => {
    if (!switched) return undefined
    playSound(switched.kind === 'none' ? 'off' : switched.kind)
    const timer = setTimeout(() => setSwitched(null), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [switched])

  const { kind } = model
  const KindIcon = ICONS[kind]
  const name = nameOf(model, t)
  const loading = kind === 'local' && model.state === 'loading'
  return (
    <div className="model-spot">
      <button
        type="button"
        className="model-badge"
        data-model={kind}
        data-state={kind === 'local' ? model.state : undefined}
        title={`${aboutOf(model, t)}. ${t.change}`}
        aria-haspopup="dialog"
        onClick={onOpen}
      >
        {/* A new one each time, so it comes in with its animation. */}
        <span key={kind} className="model-badge-icon">
          <KindIcon size={16} />
        </span>
        <span className="model-badge-kind">{kind === 'none' ? t.off : t[kind]}</span>
        {name !== null && <span className="model-badge-name">{name}</span>}
        {loading && <span className="model-badge-note">{t.loading}</span>}
      </button>
      <div className="model-notice-place" role="status">
        {switched && (
          <p
            key={`${switched.kind} ${nameOf(switched, t)}`}
            className="model-notice"
            data-model={switched.kind}
          >
            {switchedTo(switched, t)}
          </p>
        )}
      </div>
    </div>
  )
}

/** The model behind one answer, under it. */
export function AnsweredBy({ model }: { model: ModelInUse }): React.JSX.Element {
  const { model: t } = useText()
  const KindIcon = model.onDevice ? ComputerIcon : CloudIcon
  return (
    <span
      className="answered-by"
      data-model={model.onDevice ? 'local' : 'cloud'}
      title={model.onDevice ? t.byLocal(model.name) : t.byCloud(model.name)}
    >
      <KindIcon size={13} />
      {model.name}
    </span>
  )
}
