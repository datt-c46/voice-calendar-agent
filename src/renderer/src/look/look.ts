import {
  deviceSettings,
  onDeviceSettingsChange,
  saveDeviceSettings,
  type DeviceSettings
} from '../utils/deviceSettings'
import { glassOf, neededCover, type Glass } from './legibility'
import { PALETTES, paletteVars, type Hue } from './palettes'
import { readPicture } from './pictureStore'
import { backdropPicture, frostedPicture, sceneBitmap } from './pictures'
import { SCENES, sceneUrl } from './scenes'

export type Theme = 'light' | 'dark'

export const themeOf = (chosen: DeviceSettings['theme'], systemDark: boolean): Theme =>
  chosen === 'system' ? (systemDark ? 'dark' : 'light') : chosen

/** The hue of the colours in use. */
export function hueOf(
  settings: Pick<DeviceSettings, 'palette' | 'hue' | 'backdrop' | 'pictureHue'>,
  theme: Theme
): Hue {
  const { palette, hue, backdrop, pictureHue } = settings
  if (palette === 'own') return hue
  if (palette !== 'picture') return PALETTES[palette]
  if (backdrop === 'none') return PALETTES.jade
  return backdrop === 'own' ? pictureHue : SCENES[backdrop].hue[theme]
}

/** What is drawn behind the app. */
export type Picture = ImageBitmap | HTMLCanvasElement

let shown: Picture | null = null
const listeners = new Set<() => void>()

export const shownPicture = (): Picture | null => shown

export function onPictureChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function show(picture: Picture | null): void {
  if (picture === shown) return
  shown = picture
  listeners.forEach((listener) => listener())
}

interface Source {
  bitmap: ImageBitmap
  /** Address of the picture as it is seen through the boxes and the messages. */
  frost: string
  /** How solid those over it have to be, 0 to 1: all of them, and the user's own messages. */
  needed: { box: number; own: number }
}

async function loadSource(settings: DeviceSettings, theme: Theme): Promise<Source | null> {
  const { backdrop, pictureId } = settings
  if (backdrop === 'none') return null
  let bitmap: ImageBitmap
  if (backdrop === 'own') {
    const kept = pictureId ? await readPicture(pictureId) : undefined
    if (!kept) {
      // Its storage was cleared: no picture, rather than one that never comes.
      if (deviceSettings().pictureId === pictureId)
        saveDeviceSettings({ backdrop: 'none', pictureId: '', pictureHue: null })
      return null
    }
    bitmap = await createImageBitmap(kept)
  } else bitmap = await sceneBitmap(sceneUrl(backdrop, theme === 'dark'))
  const { url, pixels } = frostedPicture(bitmap)
  const needed = { box: neededCover(pixels, theme), own: neededCover(pixels, theme, 'own') }
  return { bitmap, frost: url, needed }
}

/** The picture that is wanted, as it is before it is blurred. */
let wanted: { key: string; source: Promise<Source | null> } | null = null
/** The one on screen, and how. */
let current: { source: Source; blur: number } | null = null
let latest = 0

function setVar(name: string, value: string): void {
  const { style } = document.documentElement
  if (style.getPropertyValue(name) !== value) style.setProperty(name, value)
}

const percent = (share: number): string => `${(share * 100).toFixed(1)}%`

/** `ground`: the colour it is made of, which is also that of the outline of its texts. */
function setGlass(name: 'box' | 'message' | 'own', glass: Glass, ground: string): void {
  setVar(`--${name}-cover`, percent(glass.cover))
  const colour = `color-mix(in srgb, var(${ground}) ${percent(glass.outline)}, transparent)`
  const outline = [2, 4, 9].map((blur) => `0 0 ${blur}px ${colour}`).join(', ')
  setVar(`--${name}-outline`, glass.outline < 0.01 ? 'none' : outline)
}

async function showBackdrop(settings: DeviceSettings, theme: Theme): Promise<void> {
  const version = ++latest
  const { backdrop, backdropBlur, backdropStrength, boxGlass, messageGlass, pictureId } = settings
  // The same picture needs more solid boxes in one theme than in the other.
  const key = `${backdrop} ${theme} ${backdrop === 'own' ? pictureId : ''}`
  if (wanted?.key !== key) wanted = { key, source: loadSource(settings, theme) }
  let source: Source | null = null
  try {
    source = await wanted.source
  } catch (err) {
    console.warn('The background picture cannot be shown:', err)
    if (wanted?.key === key) wanted = null
  }
  if (version !== latest) return
  const before = current
  if (source) {
    const strength = backdropStrength / 100
    const { box, own } = source.needed
    setVar('--picture-strength', String(strength))
    setGlass('box', glassOf(boxGlass, box, strength), '--bg')
    setGlass('message', glassOf(messageGlass, box, strength), '--bg')
    setGlass('own', glassOf(messageGlass, own, strength), '--primary')
    setVar('--frost', `url("${source.frost}")`)
    document.documentElement.dataset.backdrop = backdrop
    if (before?.source === source && before.blur === backdropBlur) return
    current = { source, blur: backdropBlur }
    show(backdropPicture(source.bitmap, backdropBlur))
  } else {
    delete document.documentElement.dataset.backdrop
    current = null
    show(null)
  }
  if (before && before.source !== source) before.source.bitmap.close()
}

/** Nothing is to move on the page: main.css stops what is animated there, the rest has to ask. */
export const motionOff = (): boolean => document.documentElement.dataset.motion === 'off'

/** How to scroll to something. */
export const smoothly = (): ScrollBehavior => (motionOff() ? 'instant' : 'smooth')

/**
 * Puts the chosen look on the page, now and whenever it changes: light or dark, the colours, the picture behind the
 * app, and whether things move. Called before the app is drawn, so it does not change colour in front of the user.
 */
export function startLook(): void {
  const dark = window.matchMedia('(prefers-color-scheme: dark)')
  const still = window.matchMedia('(prefers-reduced-motion: reduce)')
  const update = (): void => {
    const settings = deviceSettings()
    const theme = themeOf(settings.theme, dark.matches)
    const { dataset } = document.documentElement
    dataset.theme = theme
    if (settings.animations && !still.matches) delete dataset.motion
    else dataset.motion = 'off'
    for (const [name, value] of Object.entries(paletteVars(hueOf(settings, theme))))
      setVar(name, value)
    void showBackdrop(settings, theme)
  }
  onDeviceSettingsChange(update)
  dark.addEventListener('change', update)
  still.addEventListener('change', update)
  update()
}
