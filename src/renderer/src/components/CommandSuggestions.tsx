import type { WheelEvent } from 'react'
import { useFold } from '../hooks/useFold'
import { useText } from '../hooks/useText'
import { PanelTitle } from './PanelTitle'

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
  const fold = useFold('samples')
  return (
    <section
      className={`suggestions-container${fold.folded ? ' is-folded' : ''}`}
      aria-label={t.title}
    >
      <PanelTitle title={t.title} fold={fold} />
      {!fold.folded && (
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
      )}
    </section>
  )
}
