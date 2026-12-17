import { litBox, placeGuide, type Box } from './place'

/** On screen, also when it has to be scrolled to. */
export const isShown = (selector: string): boolean =>
  document.querySelector(selector)?.checkVisibility() === true

export const shownTarget = (selectors: readonly string[] = []): HTMLElement | null => {
  const selector = selectors.find(isShown)
  return selector === undefined ? null : document.querySelector<HTMLElement>(selector)
}

/** The part of it that can be seen: what scrolls cuts it off. */
function visibleBox(element: Element): Box {
  const own = element.getBoundingClientRect()
  let { left, top, right, bottom } = own
  for (let around = element.parentElement; around; around = around.parentElement) {
    if (getComputedStyle(around).overflowX === 'visible') continue
    const edge = around.getBoundingClientRect()
    left = Math.max(left, edge.left)
    top = Math.max(top, edge.top)
    right = Math.min(right, edge.right)
    bottom = Math.min(bottom, edge.bottom)
  }
  // All of it is scrolled away, for a moment.
  if (right <= left || bottom <= top) return own
  return { left, top, width: right - left, height: bottom - top }
}

/** What is lit has round corners, rounder still when those of the target are. */
function cornerOf(element: Element, { width, height }: Box): number {
  const own = parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0
  return Math.min(Math.max(own + 6, 12), width / 2, height / 2)
}

/**
 * Keeps the light on the target and the guide beside it, wherever they move: the window changes its size, an answer
 * comes in, the text of the guide gets longer. Returns how to stop it.
 */
export function followTarget(
  tour: HTMLElement,
  guide: HTMLElement,
  selectors: readonly string[] | undefined
): () => void {
  let last = ''
  let frame = 0
  const look = (): void => {
    const size = { width: window.innerWidth, height: window.innerHeight }
    const target = shownTarget(selectors)
    const lit = target && litBox(visibleBox(target), size)
    const at = placeGuide(lit, { width: guide.offsetWidth, height: guide.offsetHeight }, size)
    // Nothing is lit: the light closes in the middle.
    const light = lit ?? { left: size.width / 2, top: size.height / 2, width: 0, height: 0 }
    const values = {
      '--light-x': `${light.left}px`,
      '--light-y': `${light.top}px`,
      '--light-w': `${light.width}px`,
      '--light-h': `${light.height}px`,
      '--light-r': `${target && lit ? cornerOf(target, lit) : 0}px`,
      '--guide-x': `${at.left}px`,
      '--guide-y': `${at.top}px`
    }
    const now = JSON.stringify(values)
    if (now !== last) {
      last = now
      for (const [name, value] of Object.entries(values)) tour.style.setProperty(name, value)
      tour.toggleAttribute('data-lit', lit !== null)
    }
    frame = requestAnimationFrame(look)
  }
  look()
  return () => cancelAnimationFrame(frame)
}
