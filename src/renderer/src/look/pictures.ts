import { mainHue } from './colour'
import type { Hue } from './palettes'

/** How far the strongest blur spreads a point, as a share of the picture's width. */
const STRONGEST = 0.04
/** A blur this wide is drawn as well with fewer pixels, and much faster. */
const SPREAD_PX = 8
const FEWEST_PX = 320
/** What is seen through a box is always this soft, so nothing in the picture disturbs the text on it. */
const FROST_PX = 160

/** Larger files are not taken: opening one could use up the memory. */
export const MAX_PICTURE_MB = 40
/** As much as a large screen shows. */
const LONGEST_SIDE = 2560

const contextOf = (
  canvas: HTMLCanvasElement | OffscreenCanvas
): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D => {
  const context = canvas.getContext('2d') as CanvasRenderingContext2D | null
  if (!context) throw new Error('no 2D drawing')
  context.imageSmoothingQuality = 'high'
  return context
}

function blurred(source: ImageBitmap, width: number, share: number): HTMLCanvasElement {
  const height = Math.max(1, Math.round((width * source.height) / source.width))
  const spread = share * width
  // Beyond its edges the picture goes on in its own colours: with nothing there it would fade out towards them.
  const edge = Math.ceil(spread * 3)
  const extended = new OffscreenCanvas(width + 2 * edge, height + 2 * edge)
  const under = contextOf(extended)
  under.drawImage(source, 0, 0, extended.width, extended.height)
  under.drawImage(source, edge, edge, width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = contextOf(canvas)
  context.filter = `blur(${spread}px)`
  context.drawImage(extended, -edge, -edge)
  return canvas
}

/** The picture as it is seen behind the app. It is blurred here, once, and not by the page with every frame. */
export function backdropPicture(
  source: ImageBitmap,
  blurPercent: number
): ImageBitmap | HTMLCanvasElement {
  if (blurPercent <= 0) return source
  const share = STRONGEST * (blurPercent / 100) ** 1.5
  const enough = Math.max(FEWEST_PX, Math.round(SPREAD_PX / share))
  return blurred(source, Math.min(source.width, enough), share)
}

/** The picture as it is seen through the boxes and the messages. */
export function frostedPicture(source: ImageBitmap): { url: string; pixels: Uint8ClampedArray } {
  const canvas = blurred(source, FROST_PX, STRONGEST)
  return { url: canvas.toDataURL(), pixels: pixelsOf(canvas) }
}

function pixelsOf(picture: HTMLCanvasElement | OffscreenCanvas): Uint8ClampedArray {
  const canvas = new OffscreenCanvas(FROST_PX, FROST_PX)
  const context = contextOf(canvas)
  context.drawImage(picture, 0, 0, FROST_PX, FROST_PX)
  return context.getImageData(0, 0, FROST_PX, FROST_PX).data
}

/** A drawn scene as a picture, so that it is drawn only once. */
export async function sceneBitmap(url: string): Promise<ImageBitmap> {
  const image = new Image()
  image.src = url
  await image.decode()
  return createImageBitmap(image)
}

export type PictureProblem = 'unreadable' | 'tooLarge'

/**
 * Makes the user's file ready to be kept: no larger than needed, and without what cameras write into it (such as where
 * it was taken).
 */
export async function preparedPicture(
  file: Blob
): Promise<{ picture: Blob; hue: Hue } | { problem: PictureProblem }> {
  if (file.size > MAX_PICTURE_MB * 1024 * 1024) return { problem: 'tooLarge' }
  let source: ImageBitmap
  try {
    source = await createImageBitmap(file)
  } catch {
    return { problem: 'unreadable' }
  }
  const scale = Math.min(1, LONGEST_SIDE / Math.max(source.width, source.height))
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(source.width * scale)),
    Math.max(1, Math.round(source.height * scale))
  )
  const context = contextOf(canvas)
  context.fillStyle = '#fff' // under a transparent picture
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  source.close()
  return {
    picture: await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 }),
    hue: mainHue(pixelsOf(canvas))
  }
}
