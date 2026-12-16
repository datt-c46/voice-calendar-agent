import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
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
import { useLlmKeys, type LlmKeysControl } from '../../hooks/useLlmKeys'
import { useLocalLlm } from '../../hooks/useLocalLlm'
import { useText } from '../../hooks/useText'
import { keyOf } from '../../utils/llmKeys'
import { ActionRow, ConfirmRow } from './actions'
import { Button, OutcomeText, Row, Section, SelectRow } from './controls'
import { EngineSection } from './EngineSection'
import { LocalLlmSection } from './LocalLlmSection'

/**
 * The model behind the assistant: an online one (LLM) with the user's own API key, or a small one on this computer
 * (SLM). `onGeminiKey`: a Gemini key was saved or removed, which also changes the voices to choose from.
 */
export function AiTab({
  onGeminiKey
}: {
  onGeminiKey: (saved: boolean) => void
}): React.JSX.Element {
  const { settings } = useText()
  const t = settings.ai
  const keys = useLlmKeys()
  const local = useLocalLlm()

  const online = (
    <Section key="online" title={t.title} about={t.about}>
      {keys.status ? (
        <OnlineLlm
          keys={keys}
          status={keys.status}
          localInUse={local.inUse}
          onGeminiKey={onGeminiKey}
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

  return (
    <>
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
  onGeminiKey
}: {
  keys: LlmKeysControl
  status: LlmKeysStatus
  /** The model on this computer answers, whatever is said about the keys. */
  localInUse: boolean
  onGeminiKey: (saved: boolean) => void
}): React.JSX.Element {
  const { ai: t } = useText().settings
  /** null: the one in use. */
  const [chosen, setChosen] = useState<LlmProvider | null>(null)
  const [removed, setRemoved] = useState<LlmProvider | null>(null)
  const [problem, setProblem] = useState<{ of: 'provider' | 'model'; text: string } | null>(null)
  const entry = useAction()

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
  provider,
  saved,
  removed,
  action,
  onRecognized,
  onSave
}: {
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
  const { busy, outcome, run, clear } = action
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const { name, keyPage } = PROVIDERS[provider]
  const rejected = outcome !== null && !outcome.ok

  // The button that removed the key is gone with it; another key may follow.
  useEffect(() => {
    if (removed) input.current?.focus()
  }, [removed])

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
      return { ok: true, text: t.keySaved }
    })
    if (result && !result.ok) input.current?.focus()
  }

  function progress(): string | false {
    if (busy) return t.checking
    return recognized === provider && outcome === null && t.recognized(name)
  }

  return (
    <form className="settings-row" onSubmit={(event) => void save(event)}>
      <div className="settings-row-text">
        <label htmlFor={id}>{t.key(name)}</label>
        {saved && <p className="settings-hint">{t.savedKey(saved.keyHint ?? '')}</p>}
      </div>
      <div className="settings-row-below">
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
            aria-describedby={`${id}-hint`}
          />
          <Button type="submit" kind="primary" busy={busy} disabled={key.trim() === ''}>
            {saved ? t.replaceKey : t.saveKey}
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
