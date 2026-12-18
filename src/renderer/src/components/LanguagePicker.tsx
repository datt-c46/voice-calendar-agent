import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Lang } from '../../../shared/backend'
import { LANGUAGE_PICKER, LANGUAGES } from '../../../shared/i18n'
import { useLang } from '../hooks/useText'
import { languageOfSystem, storedLanguage } from '../utils/preferences'
import { LanguageFlag } from './flags'
import { CheckIcon } from './icons'
import './language-picker.css'

/**
 * The first thing on the first start: the language, by the flags of its countries, in English whatever the language. It
 * offers the language used on this machine so far, or else the system's. It stays until one is chosen: Escape does not
 * close it, and where the browser closes it all the same (it does without a click on the page first), it opens again.
 */
export function LanguagePicker({
  onChoose
}: {
  onChoose: (lang: Lang) => void
}): React.JSX.Element {
  const current = useLang()
  const system = useMemo(() => languageOfSystem(navigator.languages ?? []), [])
  // One saved here before (or by the account signed in, which may still come in) is the user's own; else the system's.
  const offered = storedLanguage() === null ? (system ?? current) : current
  const [picked, setPicked] = useState<Lang | null>(null)
  const chosen = picked ?? offered
  const ref = useRef<HTMLDialogElement>(null)
  /** Closed for good: chosen, or gone. */
  const over = useRef(false)
  const id = useId()

  const open = (dialog: HTMLDialogElement): void => {
    dialog.showModal()
    // On the language offered, so the arrows go from there.
    dialog.querySelector<HTMLInputElement>('input:checked')?.focus()
  }
  useLayoutEffect(() => {
    const dialog = ref.current!
    over.current = false
    open(dialog)
    return () => {
      over.current = true
      dialog.close()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      lang="en"
      className="workspace-dialog language-picker"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-about`}
      onCancel={(event) => event.preventDefault()}
      onClose={(event) => {
        const dialog = event.currentTarget
        if (!over.current && dialog.isConnected && !dialog.open) open(dialog)
      }}
    >
      <form
        className="language-picker-form"
        onSubmit={(event) => {
          event.preventDefault()
          over.current = true
          onChoose(chosen)
        }}
      >
        <h2 id={`${id}-title`}>{LANGUAGE_PICKER.title}</h2>
        <p id={`${id}-about`} className="language-picker-about">
          {LANGUAGE_PICKER.about}
        </p>
        <div
          className="language-picker-choices"
          role="radiogroup"
          aria-labelledby={`${id}-title`}
          onKeyDown={(event) => {
            // Enter on a language takes it, as the button does.
            if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return
            event.preventDefault()
            event.currentTarget.closest('form')?.requestSubmit()
          }}
        >
          {LANGUAGES.map(({ id: lang, name, english, country }) => (
            <label key={lang} data-lang={lang}>
              <input
                type="radio"
                name={`${id}-language`}
                value={lang}
                checked={chosen === lang}
                onChange={() => setPicked(lang)}
              />
              <LanguageFlag lang={lang} />
              <span className="language-picker-country">{country}</span>
              <span className="language-picker-name">
                <span lang={lang}>{name}</span>
                {english !== name && <span> · {english}</span>}
              </span>
              <span className="language-picker-check" aria-hidden="true">
                <CheckIcon size={18} />
              </span>
            </label>
          ))}
        </div>
        <button type="submit" className="btn btn-primary language-picker-go">
          {LANGUAGE_PICKER.go}
        </button>
      </form>
    </dialog>
  )
}
