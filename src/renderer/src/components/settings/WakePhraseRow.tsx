import { useId, useRef, useState, type FormEvent } from 'react'
import {
  cleanWakePhrase,
  DEFAULT_WAKE_PHRASES,
  type WakePhraseProblem
} from '../../../../shared/wakePhrase'
import { useAction } from '../../hooks/useAction'
import { useLang, useText } from '../../hooks/useText'
import { saveWakePhrase } from '../../utils/preferences'
import { Button, OutcomeText } from './controls'

/** The wake phrase of the chosen language. It has its own button: it is checked before it can be used. */
export function WakePhraseRow({ saved }: { saved: string }): React.JSX.Element {
  const { settings } = useText()
  const t = settings.microphone
  const language = useLang()
  /** What is being typed, and for which language; null: nothing yet. */
  const [draft, setDraft] = useState<{ language: string; phrase: string } | null>(null)
  const { busy, outcome, run, clear } = useAction()
  const input = useRef<HTMLInputElement>(null)
  const id = useId()

  const standard = DEFAULT_WAKE_PHRASES[language]
  const phrase = draft?.language === language ? draft.phrase : saved
  // An empty phrase means the default one.
  const wanted = cleanWakePhrase(phrase) || standard
  const rejected = outcome !== null && !outcome.ok

  async function save(next: string): Promise<void> {
    const result = await run(async () => {
      let problem: WakePhraseProblem | null
      try {
        problem = await window.api.checkWakePhrase({ language, wakePhrase: next })
      } catch {
        return { ok: false, text: t.wakePhraseFailed }
      }
      if (problem) return { ok: false, text: t.wakePhraseProblems[problem] }
      saveWakePhrase(language, next)
      setDraft(null)
      return { ok: true, text: settings.saved }
    })
    if (result && !result.ok) input.current?.focus()
  }

  return (
    <form
      className="settings-row"
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        if (wanted !== saved) void save(wanted)
        else setDraft(null)
      }}
    >
      <div className="settings-row-text">
        <label htmlFor={id}>{t.wakePhrase}</label>
        <p id={`${id}-hint`} className="settings-hint">
          {t.wakePhraseHint(standard)}
        </p>
      </div>
      <div className="settings-row-below">
        <div className="settings-entry">
          <input
            id={id}
            ref={input}
            className="settings-control"
            lang={language}
            value={phrase}
            placeholder={standard}
            maxLength={60}
            readOnly={busy}
            onChange={(event) => {
              setDraft({ language, phrase: event.target.value })
              clear()
            }}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={rejected}
            aria-describedby={`${id}-hint`}
          />
          <Button type="submit" busy={busy} disabled={wanted === saved}>
            {t.wakePhraseSave}
          </Button>
        </div>
        {saved !== standard && (
          <button
            type="button"
            className="link-btn"
            aria-disabled={busy || undefined}
            onClick={() => void save(standard)}
          >
            {t.wakePhraseReset}
          </button>
        )}
        <OutcomeText outcome={outcome} />
      </div>
    </form>
  )
}
