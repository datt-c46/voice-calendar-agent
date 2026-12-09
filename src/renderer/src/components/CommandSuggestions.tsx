import type { WheelEvent } from 'react'

const SUGGESTIONS = [
  'Ngày mai tôi có lịch gì?',
  'Đặt lịch họp nhóm lúc 9 giờ sáng mai',
  'Chiều thứ sáu tôi rảnh lúc nào?',
  'Dời cuộc họp nhóm sáng mai sang 10 giờ'
]

interface CommandSuggestionsProps {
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
  onSelectSuggestion,
  disabled
}: CommandSuggestionsProps): React.JSX.Element {
  return (
    <section className="suggestions-container" aria-label="Câu lệnh mẫu">
      <h2 className="panel-title">Câu lệnh mẫu</h2>
      <div className="suggestion-list" onWheel={scrollSamples}>
        {SUGGESTIONS.map((text) => (
          <button
            key={text}
            className="suggestion-chip"
            disabled={disabled}
            onClick={() => onSelectSuggestion(text)}
            title={`Điền câu lệnh: ${text}`}
            type="button"
          >
            {text}
          </button>
        ))}
      </div>
    </section>
  )
}
