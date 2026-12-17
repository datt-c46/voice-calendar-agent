import { useCallback, useId, useRef, useState, type FormEvent } from 'react'
import {
  FEEDBACK_KINDS,
  FEEDBACK_MAX_LENGTH,
  type FeedbackDetails,
  type FeedbackKind
} from '../../../../shared/feedback'
import type { Messages } from '../../../../shared/i18n'
import { useAction } from '../../hooks/useAction'
import { useDeviceSettings } from '../../hooks/useDeviceSettings'
import { useLoad } from '../../hooks/useLoad'
import { useLang, useText } from '../../hooks/useText'
import { CopyButton } from '../CopyButton'
import { OutcomeBelow } from './actions'
import { Button, ChoiceRow, Row, Section, SwitchRow } from './controls'

interface Draft {
  kind: FeedbackKind
  message: string
}

const EMPTY: Draft = { kind: 'idea', message: '' }

/**
 * What was typed but not sent, and by whom: it outlives the dialog, since one goes back to the app to look at what
 * went wrong.
 */
let kept: { account: string; draft: Draft } | null = null

function detailLines(
  { appVersion, system, language, model, errors }: FeedbackDetails,
  t: Messages['settings']['feedback'],
  time: Intl.DateTimeFormat
): string[] {
  return [
    `${t.version}: ${appVersion}`,
    `${t.system}: ${system}`,
    `${t.language}: ${language}`,
    `${t.model}: ${model ?? t.noModel}`,
    `${t.errors}: ${errors.length === 0 ? t.noErrors : ''}`.trimEnd(),
    ...errors.map(({ at, action, code }) => `• ${time.format(new Date(at))} ${action} ${code}`)
  ]
}

/** Ideas and problem reports for the team; the technical details that go with them are shown before they are sent. */
export function FeedbackTab({ account }: { account: string }): React.JSX.Element {
  const { settings } = useText()
  const t = settings.feedback
  const lang = useLang()
  const { localLlm, localModel } = useDeviceSettings()
  const used = localLlm ? localModel : null
  const { state } = useLoad(useCallback(() => window.api.getFeedbackDetails(used), [used]))
  const [draft, setDraft] = useState(() => (kept?.account === account ? kept.draft : EMPTY))
  /** null: the user left the switch alone. */
  const [wanted, setWanted] = useState<boolean | null>(null)
  const { busy, outcome, run, clear } = useAction()
  const field = useRef<HTMLTextAreaElement>(null)
  const id = useId()

  const { kind, message } = draft
  const withDetails = wanted ?? kind === 'bug'
  const time = new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' })
  const lines = state.status === 'ready' ? detailLines(state.value, t, time) : []
  const full = message.length >= FEEDBACK_MAX_LENGTH

  function change(next: Partial<Draft>): void {
    const changed = { ...draft, ...next }
    kept = { account, draft: changed }
    setDraft(changed)
    clear()
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (busy || message.trim() === '') return
    const result = await run(async () => {
      await window.api.sendFeedback({ kind, message, withDetails })
      kept = null
      setDraft({ ...EMPTY, kind })
      return { ok: true, text: t.sent }
    })
    // The button has nothing left to send; what came of it stays in view.
    if (result?.ok) field.current?.focus({ preventScroll: true })
  }

  return (
    <form onSubmit={(event) => void submit(event)}>
      <Section about={t.about}>
        <ChoiceRow
          label={t.kind}
          value={kind}
          options={FEEDBACK_KINDS.map((value) => ({ value, label: t.kinds[value] }))}
          onChange={(value) => change({ kind: value })}
        />
        <Row
          id={id}
          labelled
          label={t.message}
          hint={t.ask[kind]}
          below={
            <>
              <textarea
                ref={field}
                id={id}
                className="settings-control"
                rows={4}
                maxLength={FEEDBACK_MAX_LENGTH}
                value={message}
                readOnly={busy}
                onChange={(event) => change({ message: event.target.value })}
                aria-describedby={`${id}-hint`}
              />
              {full && (
                <p className="settings-hint" role="status">
                  {t.full(FEEDBACK_MAX_LENGTH)}
                </p>
              )}
            </>
          }
        />
        <SwitchRow
          label={t.details}
          hint={t.detailsHint}
          checked={withDetails}
          onChange={setWanted}
          below={
            withDetails && (
              <ul className="feedback-details" aria-label={t.details}>
                {(lines.length > 0 ? lines : [t.reading]).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )
          }
        />
        <div className="settings-row">
          <div className="settings-row-below">
            <div className="settings-buttons">
              <Button type="submit" kind="primary" busy={busy} disabled={message.trim() === ''}>
                {t.send}
              </Button>
              {outcome?.ok === false && (
                <CopyButton
                  text={[message, ...(withDetails ? ['', ...lines] : [])].join('\n')}
                  label={t.copy}
                />
              )}
            </div>
            <OutcomeBelow busy={busy} outcome={outcome} progress={t.sending} />
          </div>
        </div>
      </Section>
    </form>
  )
}
