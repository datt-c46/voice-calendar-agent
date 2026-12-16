import { useId } from 'react'
import type { LlmKeysStatus } from '../../../../shared/backend'
import type { LocalLlmControl } from '../../hooks/useLocalLlm'
import { useText } from '../../hooks/useText'
import { answeringModel } from '../../utils/answeringModel'
import { CloudIcon, ComputerIcon } from '../icons'
import '../model-badge.css'

/** Which model answers: an online one or the one on this computer. One click changes it. */
export function EngineSection({
  keys,
  local
}: {
  /** null until they are known. */
  keys: LlmKeysStatus | null
  local: LocalLlmControl
}): React.JSX.Element {
  const { settings, model: names } = useText()
  const t = settings.ai.engine
  const id = useId()
  const cloud = answeringModel(false, null, keys)
  const { status, inUse } = local

  function cloudModel(): string {
    if (cloud === null) return '…'
    return cloud.kind === 'cloud' ? cloud.name : t.noKey
  }

  function localModel(): string {
    if (!status) return '…'
    if (status.state === 'no-runtime') return names.noRuntime
    if (status.state === 'downloading') return t.downloading(status.percent ?? 0)
    return status.state === 'installed' ? status.model : t.noModel
  }

  const options = [
    {
      kind: 'cloud',
      Icon: CloudIcon,
      about: t.cloudAbout,
      model: cloudModel(),
      checked: !inUse,
      // Also without a key: it is how the one on this computer is turned off.
      usable: true,
      answers: cloud?.kind === 'cloud'
    },
    {
      kind: 'local',
      Icon: ComputerIcon,
      about: t.localAbout,
      model: localModel(),
      checked: inUse,
      usable: inUse || status?.state === 'installed',
      answers: status?.state === 'installed'
    }
  ] as const

  return (
    <section className="settings-section" aria-labelledby={id}>
      <h4 id={id}>{t.title}</h4>
      <div className="engine-switch" role="radiogroup" aria-labelledby={id}>
        {options.map(({ kind, Icon, about, model, checked, usable, answers }) => (
          <label key={kind} className="engine" data-model={kind}>
            <input
              type="radio"
              name={id}
              value={kind}
              checked={checked}
              disabled={!usable}
              onChange={() => local.turnOn(kind === 'local')}
            />
            <span className="engine-icon">
              <Icon size={22} />
            </span>
            <span className="engine-kind">{t[kind]}</span>
            <span className="engine-about">{about}</span>
            <span className="engine-foot">
              <span className="engine-model">{model}</span>
              {answers && <span className="engine-state">{checked ? t.inUse : t.choose}</span>}
            </span>
          </label>
        ))}
      </div>
    </section>
  )
}
