/** How well the texts on screen can be told from what is really drawn behind them. */
import type { ElectronApp } from './electronApp'
import { settled } from './page'

export interface ShownText {
  text: string
  /** WCAG: 1 (cannot be seen) to 21. */
  ratio: number
}

/** Once it is over, everything that had changed on the page has been drawn. */
const TWO_FRAMES =
  'new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))'

/**
 * Takes a picture of the page without its texts, and compares the colour of every text with the pixels where it stands.
 * Texts of disabled controls do not count.
 */
export async function shownTexts(app: ElectronApp, scope = '.app-container'): Promise<ShownText[]> {
  // After a resize some parts come and go only in the next frame.
  await app.evaluate(TWO_FRAMES)
  await settled(app)
  await app.evaluate(`(() => {
    const texts = (window.__texts = [])
    const walker = document.createTreeWalker(document.querySelector(${JSON.stringify(scope)}), NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement
      if (!node.data.trim() || parent.closest('.sr-only, :disabled, label:has(:disabled), option')) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const { left, top, right, bottom } of range.getClientRects()) {
        // Only what is on screen: not scrolled away, cut off or covered.
        const box = { left, top, right, bottom }
        for (let around = parent; around; around = around.parentElement) {
          if (getComputedStyle(around).overflowX === 'visible') continue
          const edge = around.getBoundingClientRect()
          box.left = Math.max(box.left, edge.left)
          box.top = Math.max(box.top, edge.top)
          box.right = Math.min(box.right, edge.right)
          box.bottom = Math.min(box.bottom, edge.bottom)
        }
        const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2]
        if (box.right - box.left < 6 || box.bottom - box.top < 6) continue
        if (!parent.contains(document.elementFromPoint(x, y))) continue
        texts.push({ text: node.data.trim().slice(0, 40), colour: getComputedStyle(parent).color, box })
      }
    }
    const style = document.head.appendChild(document.createElement('style'))
    style.id = 'no-texts'
    style.textContent = '* { color: transparent !important; transition: none !important }'
  })()`)
  await app.evaluate(TWO_FRAMES)
  const { data } = await app.cdp<{ data: string }>('Page.captureScreenshot', { format: 'png' })
  return app.evaluate<ShownText[]>(`(async () => {
    // The colours come back at once, not by a transition that the next look at the page would catch half-way.
    const style = document.getElementById('no-texts')
    style.textContent = '* { transition: none !important }'
    getComputedStyle(document.body).color
    style.remove()
    const image = new Image()
    image.src = 'data:image/png;base64,${data}'
    await image.decode()
    const scale = image.width / innerWidth
    const canvas = new OffscreenCanvas(image.width, image.height)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    const linear = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    const luminance = (p, i) => 0.2126 * linear(p[i]) + 0.7152 * linear(p[i + 1]) + 0.0722 * linear(p[i + 2])
    return window.__texts.map(({ text, colour, box }) => {
      context.fillStyle = colour
      context.fillRect(0, 0, 1, 1)
      const ink = luminance(context.getImageData(0, 0, 1, 1).data, 0)
      context.drawImage(image, 0, 0)
      const area = context.getImageData(
        Math.round((box.left + 1) * scale), Math.round((box.top + 2) * scale),
        Math.round((box.right - box.left - 2) * scale), Math.round((box.bottom - box.top - 4) * scale)
      ).data
      const ratios = []
      for (let i = 0; i < area.length; i += 4) {
        const behind = luminance(area, i)
        ratios.push((Math.max(ink, behind) + 0.05) / (Math.min(ink, behind) + 0.05))
      }
      ratios.sort((a, b) => a - b)
      return { text, ratio: ratios[Math.floor(ratios.length / 100)] } // a hundredth may be a line beside it
    })
  })()`)
}
