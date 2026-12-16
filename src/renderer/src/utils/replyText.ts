import type { CalendarEventDTO } from '../../../shared/backend'

/** What a reply that is shown with event cards says above and below them. */
export interface TextAroundCards {
  before: string
  after: string
}

const BULLET = '• '
/** What follows the title in the line of an event: its time in brackets, "（…）" in Chinese. */
const TIME = /^(?: \([^()]*\)|（[^（）]*）)$/
/** "… và 5 lịch khác.", "… and 5 more.", "……还有 5 个日程。": the server lists ten events at most. */
const MORE = '…'

/**
 * The server also lists the events of a reply in its text ("• Tập gym (06:00 - 07:00, Thứ Năm 17/12/2026)"). On
 * screen their cards stand in the place of those lines; every other line is kept.
 *
 * Only the first list is about the cards. A second one ("Đã tạo 2 lịch: … Chưa tạo được: …") names events that have
 * none, mostly with the same title as the created ones.
 */
export function textAroundCards(
  text: string,
  events: readonly Pick<CalendarEventDTO, 'summary'>[]
): TextAroundCards {
  const lines = text.split('\n')
  const hasCard = (line: string): boolean =>
    events.some(({ summary }) => {
      const start = BULLET + summary
      return line.startsWith(start) && TIME.test(line.slice(start.length))
    })
  const first = lines.findIndex(hasCard)
  if (first < 0) return { before: text, after: '' }

  let end = first
  while (lines[end]?.startsWith(BULLET)) end++
  const others = lines.slice(first, end).filter((line) => !hasCard(line))
  // The events that are only counted have their cards too.
  const rest = lines.slice(lines[end]?.startsWith(MORE) ? end + 1 : end)
  return { before: lines.slice(0, first).join('\n'), after: [...others, ...rest].join('\n') }
}
