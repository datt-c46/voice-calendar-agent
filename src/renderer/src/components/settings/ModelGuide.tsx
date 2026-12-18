import { useId, type ReactNode } from 'react'
import { PROVIDERS } from '../../../../shared/llmProviders'
import { useText } from '../../hooks/useText'
import { CloudIcon, ComputerIcon, LinkOutIcon } from '../icons'
import '../model-badge.css'
import { Button } from './controls'
import { GuidePicture, type GuideStep } from './guidePictures'
import './model-guide.css'

export type ModelChoice = 'cloud' | 'local'

/** In the colours the app gives each of them everywhere (model-badge.css). */
const CHOICES = [
  { kind: 'cloud', Icon: CloudIcon },
  { kind: 'local', Icon: ComputerIcon }
] as const

const STEPS: readonly GuideStep[] = ['open', 'signIn', 'create', 'copy']
const NOTES = ['wait', 'privacy', 'account'] as const

/**
 * What the assistant needs and how to get it, for whoever has no model yet or came here to choose one: Cloud shows the
 * way to a free key of Gemini, Local what `local` brings. Which of the two is shown is up to the caller, so that the
 * guide of the other one can switch it.
 */
export function ModelGuide({
  choice,
  onChoice,
  local,
  onShowKeyField
}: {
  choice: ModelChoice
  onChoice: (choice: ModelChoice) => void
  /** The guide to a model on this computer. */
  local?: ReactNode
  /** Leads to the field where the key is pasted. */
  onShowKeyField: () => void
}): React.JSX.Element {
  const { settings } = useText()
  const t = settings.ai.guide
  const id = useId()
  return (
    <section className="model-guide" aria-labelledby={`${id}-title`}>
      <h4 id={`${id}-title`}>{t.title}</h4>
      <p id={`${id}-about`} className="model-guide-about">
        {t.about}
      </p>
      <div
        className="model-guide-choices"
        role="radiogroup"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-about`}
      >
        {CHOICES.map(({ kind, Icon }) => (
          <label key={kind} data-model={kind}>
            <input
              type="radio"
              name={id}
              value={kind}
              checked={choice === kind}
              onChange={() => onChoice(kind)}
              aria-controls={`${id}-panel`}
            />
            <Icon size={18} />
            {settings.ai.engine[kind]}
          </label>
        ))}
      </div>
      {/* Drawn anew for the other choice, which comes in softly (motion.css). */}
      <div key={choice} id={`${id}-panel`} className="model-guide-panel">
        {choice === 'cloud' ? <CloudGuide onShowKeyField={onShowKeyField} /> : local}
      </div>
    </section>
  )
}

/** The way to a free key of Gemini, step by step, each with its picture, then to the field where it goes. */
function CloudGuide({ onShowKeyField }: { onShowKeyField: () => void }): React.JSX.Element {
  const t = useText().settings.ai.guide.cloud
  return (
    <>
      <h5>{t.title}</h5>
      <ol className="model-guide-steps">
        {STEPS.map((step) => (
          <li key={step} className="model-guide-step">
            <div className="model-guide-step-text">
              <p>{t.steps[step]}</p>
              {step === 'open' && (
                // Opens in the browser of the system, as every link of the app does.
                <a
                  className="btn settings-btn btn-primary"
                  href={PROVIDERS.gemini.keyPage}
                  target="_blank"
                  rel="noreferrer"
                >
                  <LinkOutIcon size={16} />
                  {t.open}
                </a>
              )}
            </div>
            <GuidePicture step={step} label={t.pictures[step]} callout={t.callout} />
          </li>
        ))}
      </ol>
      <div className="model-guide-paste">
        <Button onClick={onShowKeyField}>{t.paste}</Button>
      </div>
      <div className="model-guide-notes">
        <p>{t.notesTitle}</p>
        <ul>
          {NOTES.map((note) => (
            <li key={note}>{t.notes[note]}</li>
          ))}
        </ul>
      </div>
    </>
  )
}
