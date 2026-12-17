export interface Size {
  width: number
  height: number
}
export interface Box extends Size {
  left: number
  top: number
}

/** Between the part that is lit and its edge, between it and the guide, and between the guide and the window. */
const PADDING = 6
const GAP = 16
const MARGIN = 12

const between = (min: number, value: number, max: number): number =>
  Math.max(min, Math.min(value, max))

/** What is lit: the target with a little room around it, within the window. */
export function litBox(target: Box, window: Size): Box {
  const left = Math.max(target.left - PADDING, 2)
  const top = Math.max(target.top - PADDING, 2)
  const right = Math.min(target.left + target.width + PADDING, window.width - 2)
  const bottom = Math.min(target.top + target.height + PADDING, window.height - 2)
  return { left, top, width: Math.max(right - left, 0), height: Math.max(bottom - top, 0) }
}

/**
 * Where the guide stands: under the part that is lit, else above it, else beside it, so that it covers nothing of it.
 * Where no side has the room, on the one with the most. In the middle of the window when nothing is lit.
 */
export function placeGuide(
  lit: Box | null,
  guide: Size,
  window: Size
): { left: number; top: number } {
  const within = (left: number, top: number): { left: number; top: number } => ({
    left: Math.round(between(MARGIN, left, window.width - guide.width - MARGIN)),
    top: Math.round(between(MARGIN, top, window.height - guide.height - MARGIN))
  })
  if (!lit) return within((window.width - guide.width) / 2, (window.height - guide.height) / 2)

  const centre = {
    left: lit.left + (lit.width - guide.width) / 2,
    top: lit.top + (lit.height - guide.height) / 2
  }
  const right = lit.left + lit.width
  const bottom = lit.top + lit.height
  const sides = [
    { room: window.height - bottom - guide.height, left: centre.left, top: bottom + GAP },
    { room: lit.top - guide.height, left: centre.left, top: lit.top - GAP - guide.height },
    { room: window.width - right - guide.width, left: right + GAP, top: centre.top },
    { room: lit.left - guide.width, left: lit.left - GAP - guide.width, top: centre.top }
  ]
  const side =
    sides.find(({ room }) => room >= GAP + MARGIN) ??
    sides.reduce((best, other) => (other.room > best.room ? other : best))
  return within(side.left, side.top)
}
