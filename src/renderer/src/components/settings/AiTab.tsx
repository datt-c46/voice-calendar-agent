import {
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type Ref
} from 'react'
import { flushSync } from 'react-dom'
import type { LlmKeyChange, LlmKeysStatus, LlmKeyStatus } from '../../../../shared/backend'
import { parseIpcError } from '../../../../shared/errors'
import {
  isLlmProvider,
  LLM_PROVIDERS,
  providerOfKey,
  PROVIDERS,
  type LlmProvider
} from '../../../../shared/llmProviders'
import { useAction } from '../../hooks/useAction'
import type { LlmKeysControl } from '../../hooks/useLlmKeys'
import { useLocalLlm } from '../../hooks/useLocalLlm'
import { useText } from '../../hooks/useText'
import { smoothly } from '../../look/look'
import { keyOf } from '../../utils/llmKeys'
import { showsModelGuide } from '../../utils/modelGuide'
import { ActionRow, ConfirmRow } from './actions'
import { Button, OutcomeText, Row, Section, SelectRow } from './controls'
import { EngineSection } from './EngineSection'
import { LocalGuide } from './LocalGuide'
import { LocalLlmSection } from './LocalLlmSection'
import { ModelGuide, type ModelChoice } from './ModelGuide'

/** The provider whose key the guide shows how to get. */
const GUIDED: LlmProvider = 'gemini'

/** What the guide to a model asks of the field of the key. */
interface KeyField {
  /** Brings it into view, lit up, with the keyboard in it. */
  call: () => void
}

/**
 * The model behind the assistant: an online one (LLM) with the user's own API key, or a small one on this computer
 * (SLM). `keys`: the user's keys, which the Sound tab needs too. `onGeminiKey`: a Gemini key was saved or removed,
 * which also changes the voices to choose from. `guide`: Settings were opened to choose a model, so the guide to one
 * stands on top, at first on Cloud; it also does by itself for whoever has no model at all.
 */
export function AiTab({
  keys,
  onGeminiKey,
  guide = false
}: {
  keys: LlmKeysControl
  onGeminiKey: (saved: boolean) => void
  guide?: boolean
}): React.JSX.Element {
  const { settings } = useText()
  const t = settings.ai
  const local = useLocalLlm()
  const [guideChoice, setGuideChoice] = useState<ModelChoice>('cloud')
  const keyField = useRef<KeyField>(null)

  const online = (
    <Section key="online" title={t.title} about={t.about}>
      {keys.status ? (
        <OnlineLlm
          keys={keys}
          status={keys.status}
          localInUse={local.inUse}
          onGeminiKey={onGeminiKey}
          keyField={keyField}
        />
      ) : (
        <Row
          id="llm-keys"
          label={t.provider}
          hint={keys.unreadable ? t.keyLoadFailed : t.keyLoading}
        >
          {keys.unreadable && <Button onClick={keys.retry}>{settings.reload}</Button>}
        </Row>
      )}
    </Section>
  )
  const onDevice = <LocalLlmSection key="local" local={local} />

  /** The field of the key, once the keys are known; till then the row that says why, with its button to try again. */
  function showKeyField(): void {
    if (keyField.current) return keyField.current.call()
    const row = document.getElementById('llm-keys-hint')?.closest<HTMLElement>('.settings-row')
    row?.scrollIntoView({ block: 'center', behavior: smoothly() })
    row?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
  }

  /** The guide to Local found this computer too weak: on to Cloud, with the keyboard on that choice. */
  function toCloud(): void {
    flushSync(() => setGuideChoice('cloud'))
    document.querySelector<HTMLElement>(".model-guide-choices input[value='cloud']")?.focus()
  }

  const guideShown = showsModelGuide(guide, keys.status, local)
  const guideWasShown = useRef(guideShown)
  // A model chosen in the guide takes it away, with the button the keyboard was on: on to the model in use instead.
  useLayoutEffect(() => {
    const lost =
      document.activeElement === document.body || document.activeElement?.tagName === 'DIALOG'
    if (guideWasShown.current && !guideShown && lost)
      document.querySelector<HTMLElement>('.engine input:checked')?.focus()
    guideWasShown.current = guideShown
  }, [guideShown])

  return (
    <>
      {guideShown && (
        <ModelGuide
          choice={guideChoice}
          onChoice={setGuideChoice}
          local={<LocalGuide local={local} onUseCloud={toCloud} />}
          onShowKeyField={showKeyField}
        />
      )}
      <EngineSection keys={keys.status} local={local} />
      {/* What belongs to the chosen one comes first. */}
      {local.inUse ? [onDevice, online] : [online, onDevice]}
    </>
  )
}

function OnlineLlm({
  keys,
  status,
  localInUse,
  onGeminiKey,
  keyField
}: {
  keys: LlmKeysControl
  status: LlmKeysStatus
  /** The model on this computer answers, whatever is said about the keys. */
  localInUse: boolean
  onGeminiKey: (saved: boolean) => void
  /** The guide to a model calls for the field of its key here. */
  keyField: Ref<KeyField>
}): React.JSX.Element {
  const { ai: t } = useText().settings
  /** null: the one in use. */
  const [chosen, setChosen] = useState<LlmProvider | null>(null)
  const [removed, setRemoved] = useState<LlmProvider | null>(null)
  const [problem, setProblem] = useState<{ of: 'provider' | 'model'; text: string } | null>(null)
  const entry = useAction()
  const form = useRef<KeyField>(null)

  const provider = chosen ?? status.active ?? LLM_PROVIDERS[0]
  const { name } = PROVIDERS[provider]
  const key = keyOf(status, provider)
  const saved = key?.configured ? key : null
  const inUse = status.enabled && !localInUse && saved !== null && status.active === provider

  function show(next: LlmProvider): void {
    setChosen(next)
    setRemoved(null)
    setProblem(null)
  }

  useImperativeHandle(keyField, () => ({
    call() {
      // The key the guide shows how to get goes into the field of its own provider.
      if (provider !== GUIDED) {
        show(GUIDED)
        entry.clear()
      }
      form.current?.call()
    }
  }))

  async function change(of: LlmProvider, wanted: LlmKeyChange): Promise<void> {
    setProblem(null)
    try {
      await keys.change(of, wanted)
    } catch (err) {
      if (wanted.active) setChosen((now) => (now === of ? null : now))
      setProblem({ of: wanted.active ? 'provider' : 'model', text: parseIpcError(err).message })
    }
  }

  /** A provider with a key is used at once; another one waits for its key. */
  function choose(next: LlmProvider): void {
    show(next)
    entry.clear()
    if (keyOf(status, next)?.configured && status.active !== next)
      void change(next, { active: true })
  }

  async function save(apiKey: string): Promise<void> {
    await keys.save(provider, apiKey)
    show(provider)
    if (provider === 'gemini') onGeminiKey(true)
  }

  async function remove(): Promise<null> {
    await keys.remove(provider)
    show(provider)
    setRemoved(provider)
    if (provider === 'gemini') onGeminiKey(false)
    // Said next to the key field: the row with the question goes away with the key.
    void entry.run(async () => ({ ok: true, text: t.keyRemoved }))
    return null
  }

  function state(): string {
    if (!status.enabled) return t.rulesOnly
    if (localInUse) return t.local.instead
    if (saved && inUse) return t.active(saved.model)
    if (status.active === null) return t.inactive
    const active = PROVIDERS[status.active].name
    return saved ? t.otherActive(active) : t.switchTo(active, name)
  }

  return (
    <>
      <SelectRow
        label={t.provider}
        hint={state()}
        on={inUse}
        error={problem?.of === 'provider' ? problem.text : undefined}
        value={provider}
        options={status.keys.map((one) => {
          const { label } = PROVIDERS[one.provider]
          return { value: one.provider, label: one.configured ? t.withKey(label) : label }
        })}
        onChange={(next) => {
          if (isLlmProvider(next)) choose(next)
        }}
      />
      <KeyForm
        ref={form}
        provider={provider}
        saved={saved}
        removed={removed === provider}
        action={entry}
        onRecognized={show}
        onSave={save}
      />
      {saved && (
        <>
          {status.enabled && (
            <SelectRow
              label={t.model}
              error={problem?.of === 'model' ? problem.text : undefined}
              value={saved.model}
              options={saved.models.map((model, i) => ({
                value: model,
                label: i === 0 ? t.defaultModel(model) : model
              }))}
              onChange={(model) => void change(provider, { model })}
            />
          )}
          <ActionRow
            // Another key or model: the last result says nothing about it.
            key={`test ${provider} ${saved.keyHint} ${saved.model}`}
            label={t.test}
            hint={t.testHint(name)}
            button={t.testRun}
            progress={t.testing(name)}
            onRun={async () => {
              const result = await window.api.testLlmKey(provider)
              return { ok: result === 'ok', text: t.results[result] }
            }}
          />
          <ConfirmRow
            key={`remove ${provider}`}
            label={t.remove}
            button={t.removeKey}
            question={
              status.keys.some((one) => one.configured && one.provider !== provider)
                ? t.removeHintOther
                : t.removeHint
            }
            confirm={t.removeKey}
            onConfirm={remove}
          />
        </>
      )}
    </>
  )
}

/** A key is saved by its own button: the server checks it with the provider first. */
function KeyForm({
  ref,
  provider,
  saved,
  removed,
  action,
  onRecognized,
  onSave
}: {
  /** The guide to a model calls for the field here. */
  ref: Ref<KeyField>
  provider: LlmProvider
  /** The key that is there already. */
  saved: LlmKeyStatus | null
  /** The key of this provider was just removed. */
  removed: boolean
  action: ReturnType<typeof useAction>
  /** What was entered is a key of another provider. */
  onRecognized: (provider: LlmProvider) => void
  onSave: (apiKey: string) => Promise<void>
}): React.JSX.Element {
  const { ai: t } = useText().settings
  const [key, setKey] = useState('')
  const [recognized, setRecognized] = useState<LlmProvider | null>(null)
  /** The guide called for the field, and the keyboard has not left it since. */
  const [lit, setLit] = useState(false)
  const { busy, outcome, run, clear } = action
  const form = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const { name, keyPage } = PROVIDERS[provider]
  const rejected = outcome !== null && !outcome.ok
  const saveButton = saved ? t.replaceKey : t.saveKey

  // The button that removed the key is gone with it; another key may follow.
  useEffect(() => {
    if (removed) input.current?.focus()
  }, [removed])

  useImperativeHandle(ref, () => ({
    call() {
      // Drawn first: the field is scrolled to as it is going to look, and a screen reader reads the hint with it.
      flushSync(() => setLit(true))
      form.current?.scrollIntoView({ block: 'center', behavior: smoothly() })
      input.current?.focus({ preventScroll: true })
    }
  }))

  /** Whether the keyboard left the form is known once it is elsewhere; it stays while only the window lost it. */
  function left(): void {
    setTimeout(() => {
      if (!form.current?.contains(document.activeElement)) setLit(false)
    })
  }

  function enter(text: string): void {
    setKey(text)
    clear()
    const owner = providerOfKey(text)
    if (owner === null || owner === provider) {
      if (owner !== recognized) setRecognized(null)
      return
    }
    setRecognized(owner)
    onRecognized(owner)
  }

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (key.trim() === '' || busy) return
    const result = await run(async () => {
      await onSave(key.trim())
      setKey('')
      setRecognized(null)
      setLit(false)
      return { ok: true, text: t.keySaved }
    })
    if (result && !result.ok) input.current?.focus()
  }

  function progress(): string | false {
    if (busy) return t.checking
    return recognized === provider && outcome === null && t.recognized(name)
  }

  return (
    <form
      ref={form}
      className={`settings-row key-form${lit ? ' is-lit' : ''}`}
      onSubmit={(event) => void save(event)}
      onBlur={lit ? left : undefined}
    >
      <div className="settings-row-text">
        <label htmlFor={id}>{t.key(name)}</label>
        {saved && <p className="settings-hint">{t.savedKey(saved.keyHint ?? '')}</p>}
      </div>
      <div className="settings-row-below">
        {lit && (
          <p id={`${id}-call`} className="key-form-callout">
            {t.guide.cloud.pasteHint(saveButton)}
          </p>
        )}
        <div className="settings-entry">
          <input
            id={id}
            ref={input}
            type="password"
            className="settings-control"
            value={key}
            placeholder={t.keyPlaceholder}
            readOnly={busy}
            onChange={(event) => enter(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={rejected}
            aria-describedby={lit ? `${id}-call ${id}-hint` : `${id}-hint`}
          />
          <Button type="submit" kind="primary" busy={busy} disabled={key.trim() === ''}>
            {saveButton}
          </Button>
        </div>
        <OutcomeText outcome={outcome} progress={progress()} />
        <p id={`${id}-hint`} className="settings-hint">
          {t.stored(name)} {provider === 'gemini' && `${t.geminiVoices} `}
          <a href={keyPage} target="_blank" rel="noreferrer">
            {t.getKey(name)}
          </a>
        </p>
      </div>
    </form>
  )
}
