/** Red, green and blue, 0 to 255. */
export type Rgb = readonly [number, number, number]

const linear = (channel: number): number => {
  const value = channel / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

/** 0 (black) to 1 (white), as WCAG counts it. */
export const luminance = ([r, g, b]: Rgb): number =>
  0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)

/** How well a text can be told from what is behind it: 1 to 21. */
export function contrast(one: number, other: number): number {
  return (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05)
}

/** Lightness 0 to 1, colourfulness 0 to about 0.3, and the hue in degrees. */
export function oklch([r, g, b]: Rgb): [lightness: number, chroma: number, hue: number] {
  const [red, green, blue] = [linear(r), linear(g), linear(b)]
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue)
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue)
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue)
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    Math.hypot(x, y),
    ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
  ]
}

const SLOTS = 36
const DEGREES = 360 / SLOTS
/** Less colourful than this on average, a picture counts as one in greys. */
const GREY = 0.02

/** The hue that stands out in a picture, in degrees; null when it has hardly any colour. `pixels` are RGBA. */
export function mainHue(pixels: Uint8ClampedArray): number | null {
  const weights = new Array<number>(SLOTS).fill(0)
  let colourful = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const [lightness, chroma, hue] = oklch([pixels[i], pixels[i + 1], pixels[i + 2]])
    colourful += chroma
    // Near black or white a hue is hardly seen.
    const seen = Math.max(0, Math.min(1, lightness * 4 - 0.6, 4.1 - lightness * 4))
    weights[Math.floor(hue / DEGREES) % SLOTS] += chroma * seen
  }
  if (pixels.length === 0 || colourful / (pixels.length / 4) < GREY) return null
  // The strongest stretch of three neighbours, and its middle.
  const at = (slot: number): number => weights[(slot + SLOTS) % SLOTS]
  const sum = (slot: number): number => at(slot - 1) + at(slot) + at(slot + 1)
  let best = 0
  for (let slot = 1; slot < SLOTS; slot++) if (sum(slot) > sum(best)) best = slot
  if (sum(best) === 0) return null
  const middle = best + 0.5 + (at(best + 1) - at(best - 1)) / sum(best)
  return Math.round(middle * DEGREES + 360) % 360
}
