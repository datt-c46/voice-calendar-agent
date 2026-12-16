/**
 * What the tests do to the page: expressions that find a control by what the user reads, and input that goes through
 * Chromium's own pipeline, so a control that is covered, disabled or off screen fails the test.
 */
import type { ElectronApp } from './electronApp'

export const hasText = (text: string): string =>
  `document.body?.innerText.includes(${JSON.stringify(text)})`

export const element = (selector: string): string =>
  `document.querySelector(${JSON.stringify(selector)})`

/** An enabled button on screen. */
export const button = (name: string, scope = 'body'): string =>
  `[...document.querySelectorAll(${JSON.stringify(scope + ' button')})].find(b =>
    (b.getAttribute('aria-label') || b.innerText.trim()) === ${JSON.stringify(name)} && b.getClientRects().length && !b.disabled)`

/** The control of a label on screen, in the open dialog. */
export const field = (label: string): string =>
  `[...document.querySelectorAll('dialog label')].find(l =>
    l.innerText.trim() === ${JSON.stringify(label)} && l.getClientRects().length)?.control`

/** Waits until what was coming in stands where it belongs; what moves on and on does not count. */
export async function settled(app: ElectronApp): Promise<void> {
  // In something that is folded up they stand still and never end.
  await app.evaluate(`Promise.all(
    document.getAnimations()
      .filter((one) => one.effect.getComputedTiming().endTime < 2000 && one.effect.target?.checkVisibility())
      .map((one) => one.finished.catch(() => undefined))
  ).then(() => undefined)`)
}

/** Clicks like a mouse. */
export async function click(
  app: ElectronApp,
  target: string,
  label: string,
  scroll = true
): Promise<void> {
  await app.waitFor(target, label)
  await settled(app)
  const { x, y } = await app.evaluate<{ x: number; y: number }>(`(() => {
    const el = ${target}
    if (${scroll}) el.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: 'instant'})
    const rect = el.getBoundingClientRect()
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2
    if (!el.contains(document.elementFromPoint(x, y))) throw Error(${JSON.stringify(label + ' is obscured or offscreen')})
    return { x, y }
  })()`)
  for (const type of ['mousePressed', 'mouseReleased']) {
    await app.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
  }
}

const KEY_CODES = {
  Tab: 9,
  Enter: 13,
  Escape: 27,
  End: 35,
  Home: 36,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowDown: 40
}

/** Presses a key in whatever has the focus. */
export async function pressKey(
  app: ElectronApp,
  key: keyof typeof KEY_CODES,
  { shift = false } = {}
): Promise<void> {
  for (const type of ['keyDown', 'keyUp']) {
    await app.cdp('Input.dispatchKeyEvent', {
      type,
      key,
      code: key,
      windowsVirtualKeyCode: KEY_CODES[key],
      modifiers: shift ? 8 : 0,
      ...(type === 'keyDown' && key === 'Enter' ? { text: '\r' } : {})
    })
  }
}

/** Replaces the text of a field. */
export async function fill(app: ElectronApp, target: string, value: string): Promise<void> {
  await app.waitFor(target, 'field to fill')
  await app.evaluate(`(() => { const el = ${target}; el.focus(); el.select() })()`)
  await app.cdp('Input.insertText', { text: value })
}

/** Picks an option; the menu itself belongs to the system, out of reach of a test. */
export async function choose(app: ElectronApp, target: string, value: string): Promise<void> {
  const offered = `[...((${target})?.options ?? [])].some(o => o.value === ${JSON.stringify(value)})`
  await app.waitFor(offered, `the option ${value}`)
  await app.evaluate(`(() => {
    const el = ${target}
    el.value = ${JSON.stringify(value)}
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
}

/** Gives the page another size, as if the window had been resized. */
export async function viewport(app: ElectronApp, width: number, height: number): Promise<void> {
  await app.cdp('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false
  })
  await app.waitFor(
    `innerWidth === ${width} && innerHeight === ${height}`,
    'requested renderer viewport'
  )
}

/** Types a date or a time as the browser's own picker sets it. */
export const setInput = (app: ElectronApp, target: string, value: string): Promise<void> =>
  app.evaluate(`(() => {
    const el = ${target}
    el.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)})
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
