import type { WheelEvent } from 'react'
import { useText } from '../hooks/useText'

interface CommandSuggestionsProps {
  /** A language model answers: it can be asked anything. */
  llm: boolean
  onSelectSuggestion: (text: string) => void
  disabled?: boolean
}

function scrollSamples(event: WheelEvent<HTMLDivElement>): void {
  const row = event.currentTarget
  if (
    !event.shiftKey &&
    row.scrollWidth > row.clientWidth &&
    Math.abs(event.deltaY) > Math.abs(event.deltaX)
  ) {
    row.scrollLeft += event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY
  }
}

export function CommandSuggestions({
  llm,
  onSelectSuggestion,
  disabled
}: CommandSuggestionsProps): React.JSX.Element {
  const { samples: t } = useText()
  return (
    <section className="suggestions-container" aria-label={t.title}>
      <h2 className="panel-title">{t.title}</h2>
      <div className="suggestion-list" onWheel={scrollSamples}>
        {(llm ? t.llmItems : t.items).map((text) => (
          <button
            key={text}
            className="suggestion-chip"
            disabled={disabled}
            onClick={() => onSelectSuggestion(text)}
            title={t.fill(text)}
            type="button"
          >
            {text}
          </button>
        ))}
      </div>
    </section>
  )
}
