import { contrast, luminance, type Rgb } from './colour'

/**
 * What a panel is made of, and the faintest texts on it: --bg, --text-soft and --primary-hover of main.css. `enough` is
 * the contrast they need there to have the 4.5 that WCAG asks for in every other palette too, whatever the picture.
 */
const PANEL: Record<'light' | 'dark', { ground: Rgb; texts: readonly Rgb[]; enough: number }> = {
  light: {
    enough: 4.6,
    ground: [242, 251, 249],
    texts: [
      [65, 98, 94],
      [6, 103, 94]
    ]
  },
  dark: {
    enough: 5.4,
    ground: [14, 34, 34],
    texts: [
      [181, 210, 205],
      [104, 216, 204]
    ]
  }
}
const STEPS = 8

/**
 * How solid a panel over the picture has to be, 0 to 1, for text on it to stay readable wherever it stands. `pixels`
 * are RGBA, as they are seen through the panel.
 */
export function panelCover(pixels: Uint8ClampedArray, theme: 'light' | 'dark'): number {
  const { ground, texts, enough } = PANEL[theme]
  const inks = texts.map(luminance)
  const readable = (pixel: Rgb, cover: number): boolean => {
    const behind = luminance(
      pixel.map((value, i) => value + (ground[i] - value) * cover) as unknown as Rgb
    )
    return inks.every((ink) => contrast(ink, behind) >= enough)
  }
  let cover = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const pixel: Rgb = [pixels[i], pixels[i + 1], pixels[i + 2]]
    if (readable(pixel, cover)) continue
    let [low, high] = [cover, 1]
    for (let step = 0; step < STEPS; step++) {
      const middle = (low + high) / 2
      if (readable(pixel, middle)) high = middle
      else low = middle
    }
    cover = high
  }
  return cover
}
