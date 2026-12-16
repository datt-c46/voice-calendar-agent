import type { CSSProperties } from 'react'
import { EVENT_COLORS, type EventColor } from '../../../shared/backend'
import { text } from '../../../shared/i18n'

/** Google Calendar's own hex of each event colour. */
export const EVENT_COLOR_HEX: Readonly<Record<EventColor, string>> = {
  tomato: '#d50000',
  flamingo: '#e67c73',
  tangerine: '#f4511e',
  banana: '#f6bf26',
  sage: '#33b679',
  basil: '#0b8043',
  peacock: '#039be5',
  blueberry: '#3f51b5',
  lavender: '#7986cb',
  grape: '#8e24aa',
  graphite: '#616161'
}

export const isEventColor = (value: unknown): value is EventColor =>
  typeof value === 'string' && (EVENT_COLORS as readonly string[]).includes(value)

/** The hex of an event's tag; null without a tag (or with one this app does not know): the calendar's own colour. */
export function eventColorHex(color: unknown): string | null {
  return isEventColor(color) ? EVENT_COLOR_HEX[color] : null
}

/** "Đỏ", "Xanh dương": the tag as the chosen language names it; null without a tag. */
export function eventColorName(color: unknown): string | null {
  return isEventColor(color) ? text().event.colors[color] : null
}

/**
 * The colour of a tag handed to the stylesheet as `--event`; nothing without a tag, where the stylesheet uses the
 * app's own colour.
 */
export function eventStyle(color: unknown): CSSProperties | undefined {
  const hex = eventColorHex(color)
  return hex ? ({ '--event': hex } as CSSProperties) : undefined
}
