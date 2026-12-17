import { contrast, luminance, type Rgb } from './colour'

/** What the picture is seen through, and the faintest texts on it, in the colours of main.css. */
interface Ground {
  colours: readonly Rgb[]
  texts: readonly Rgb[]
  /** The contrast they need there to have the 4.5 that WCAG asks for in every other palette too, whatever the picture. */
  enough: number
}

/**
 * `box`: --bg with --text-soft and --primary-hover. `own`, the messages of the user: --primary with --on-primary. That
 * colour is a strong one, and what it makes of a red picture depends on its hue: it stands here in jade and in rose.
 */
const GROUNDS: Record<'light' | 'dark', Record<'box' | 'own', Ground>> = {
  light: {
    box: {
      enough: 4.6,
      colours: [[242, 251, 249]],
      texts: [
        [65, 98, 94],
        [6, 103, 94]
      ]
    },
    own: {
      enough: 4.7,
      colours: [
        [8, 120, 111],
        [161, 67, 100]
      ],
      texts: [[255, 255, 255]]
    }
  },
  dark: {
    box: {
      enough: 5.4,
      colours: [[14, 34, 34]],
      texts: [
        [181, 210, 205],
        [104, 216, 204]
      ]
    },
    own: { enough: 5, colours: [[66, 200, 186]], texts: [[9, 36, 34]] }
  }
}
const STEPS = 8

/**
 * How solid a box over the picture has to be, 0 to 1, for text on it to stay readable wherever it stands. `pixels` are
 * RGBA, as they are seen through the box.
 */
export function neededCover(
  pixels: Uint8ClampedArray,
  theme: 'light' | 'dark',
  ground: 'box' | 'own' = 'box'
): number {
  const { colours, texts, enough } = GROUNDS[theme][ground]
  const inks = texts.map(luminance)
  const readable = (pixel: Rgb, cover: number): boolean =>
    colours.every((colour) => {
      const behind = luminance(
        pixel.map((value, i) => value + (colour[i] - value) * cover) as unknown as Rgb
      )
      return inks.every((ink) => contrast(ink, behind) >= enough)
    })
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

/** Up to here, in percent, a box is never too clear for its texts; from there on it is for the user to judge. */
export const READABLE = 60
/** The clearest box still has a little of its own colour. */
const CLEAREST = 0.92

export interface Glass {
  /** How solid it is, 0 to 1. */
  cover: number
  /** How much its texts need an outline because it is clearer than is good for them, 0 to 1. */
  outline: number
}

/** What a box looks like that is `clear` percent see-through, over a picture that is shown with `strength` (0 to 1). */
export function glassOf(clear: number, needed: number, strength: number): Glass {
  // Never seen better through a box than beside it.
  const readable = Math.min(strength, 1 - needed)
  const most = Math.max(readable, Math.min(strength, CLEAREST))
  const beyond = Math.max(0, clear - READABLE) / (100 - READABLE)
  const cover = 1 - Math.min(1, clear / READABLE) * readable - beyond * (most - readable)
  return { cover, outline: needed > 0 ? Math.max(0, 1 - cover / needed) : 0 }
}
