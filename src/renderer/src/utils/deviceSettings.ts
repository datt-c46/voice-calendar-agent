import { SHORTCUTS, TEXT_SIZES, type WindowSettings } from '../../../shared/ipc'
import { DEFAULT_LOCAL_MODEL, isLocalModel, type LocalModelId } from '../../../shared/localModels'
import { PALETTE_IDS, type PaletteId } from '../look/palettes'
import { SCENE_IDS, type SceneId } from '../look/scenes'
import { AWAKE_IDLE_MS } from './idleClock'

export const THEMES = ['system', 'light', 'dark'] as const
/** When answers are read aloud: to every command, only to spoken ones, or never. */
export const SPEAK_MODES = ['always', 'voice', 'never'] as const
/** Seconds without a command after which the assistant waits for the wake phrase again. */
export const AWAKE_SECONDS = [15, 30, 60, 120, 300] as const
/** The cards of the right column. */
export const SIDE_PANELS = ['voice', 'agenda', 'samples'] as const
export type SidePanel = (typeof SIDE_PANELS)[number]
export const SPEECH_RATE = { min: 0.75, max: 1.5, step: 0.05 } as const

/** Settings of this machine, not of the account. An empty device id is the system's default device. */
export interface DeviceSettings extends WindowSettings {
  theme: (typeof THEMES)[number]
  /** The colours: a ready-made palette, the user's own hue, or the main one of the picture behind the app. */
  palette: PaletteId | 'own' | 'picture'
  /** The user's own hue, in degrees. */
  hue: number
  /** What is behind the app: a ready-made scene, the user's own picture, or nothing. */
  backdrop: SceneId | 'own' | 'none'
  /** In percent, like the three after it. */
  backdropBlur: number
  backdropStrength: number
  /** How clearly it is seen through the boxes on the screen, and through the messages (look/legibility.ts). */
  boxGlass: number
  messageGlass: number
  /** The user's own picture: its id in look/pictureStore.ts (empty: none) and its main hue (null: greys). */
  pictureId: string
  pictureHue: number | null
  animations: boolean
  speak: (typeof SPEAK_MODES)[number]
  speechRate: number
  /** 0 to 1. */
  speechVolume: number
  /** What the sounds and the voice are played on. */
  speakerId: string
  /** How loud the sounds of the app are, 0 to 1. */
  soundVolume: number
  /** A sound for each kind of answer. */
  answerSounds: boolean
  /** Sounds for what the user does in the app. */
  touchSounds: boolean
  microphoneId: string
  noiseSuppression: boolean
  autoGain: boolean
  /** Wait for the wake phrase while not listening. */
  wakeEnabled: boolean
  awakeSeconds: (typeof AWAKE_SECONDS)[number]
  /** Sounds when the microphone starts to listen and when it stops. */
  chimes: boolean
  /** A language model on this computer reads the messages, once it is installed: `localModel`. */
  localLlm: boolean
  localModel: LocalModelId
  /** The list of conversations stands beside the chat, where the window has room for it. */
  sidebar: boolean
  /** The cards of the right column of which only the title line is shown. */
  folded: readonly SidePanel[]
  /** The user has been through the tour for new users, or has closed it. */
  tourSeen: boolean
}

export const DEFAULT_DEVICE_SETTINGS: Readonly<DeviceSettings> = {
  theme: 'system',
  palette: 'jade',
  hue: 210,
  backdrop: 'none',
  backdropBlur: 20,
  backdropStrength: 100,
  boxGlass: 50,
  messageGlass: 50,
  pictureId: '',
  pictureHue: null,
  animations: true,
  textSize: 100,
  alwaysOnTop: false,
  shortcut: null,
  speak: 'always',
  speechRate: 1,
  speechVolume: 1,
  speakerId: '',
  soundVolume: 0.6,
  answerSounds: true,
  touchSounds: true,
  microphoneId: '',
  noiseSuppression: true,
  autoGain: true,
  wakeEnabled: false,
  awakeSeconds: (AWAKE_IDLE_MS / 1000) as DeviceSettings['awakeSeconds'],
  chimes: true,
  localLlm: false,
  localModel: DEFAULT_LOCAL_MODEL,
  sidebar: true,
  folded: [],
  tourSeen: false
}

const oneOf =
  (choices: readonly unknown[]) =>
  (value: unknown): boolean =>
    choices.includes(value)
const within =
  (min: number, max: number) =>
  (value: unknown): boolean =>
    typeof value === 'number' && value >= min && value <= max
const isBoolean = (value: unknown): boolean => typeof value === 'boolean'
const isId = (value: unknown): boolean => typeof value === 'string' && value.length <= 200
const isPercent = within(0, 100)
const isHue = within(0, 359)

const VALID: { [K in keyof DeviceSettings]: (value: unknown) => boolean } = {
  theme: oneOf(THEMES),
  palette: oneOf([...PALETTE_IDS, 'own', 'picture']),
  hue: isHue,
  backdrop: oneOf([...SCENE_IDS, 'own', 'none']),
  backdropBlur: isPercent,
  backdropStrength: isPercent,
  boxGlass: isPercent,
  messageGlass: isPercent,
  pictureId: isId,
  pictureHue: (value) => value === null || isHue(value),
  animations: isBoolean,
  textSize: oneOf(TEXT_SIZES),
  alwaysOnTop: isBoolean,
  shortcut: oneOf([null, ...SHORTCUTS]),
  speak: oneOf(SPEAK_MODES),
  speechRate: within(SPEECH_RATE.min, SPEECH_RATE.max),
  speechVolume: within(0, 1),
  speakerId: isId,
  soundVolume: within(0, 1),
  answerSounds: isBoolean,
  touchSounds: isBoolean,
  microphoneId: isId,
  noiseSuppression: isBoolean,
  autoGain: isBoolean,
  wakeEnabled: isBoolean,
  awakeSeconds: oneOf(AWAKE_SECONDS),
  chimes: isBoolean,
  localLlm: isBoolean,
  localModel: isLocalModel,
  sidebar: isBoolean,
  folded: (value) => Array.isArray(value) && value.every(oneOf(SIDE_PANELS)),
  tourSeen: isBoolean
}

const KEY = 'voice-calendar-device'
/** Where versions before this store kept the theme ("light"/"dark") and the wake switch ("on"/"off"). */
const OLD_THEME_KEY = 'voice-calendar-theme'
const OLD_WAKE_KEY = 'voice-calendar-wake-phrase'

function storage(): Storage | null {
  return typeof window === 'undefined' ? null : (window.localStorage ?? null)
}

/** Keeps every field that is usable: one damaged or outdated value must not cost the others. */
function usable(stored: unknown): Partial<DeviceSettings> {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {}
  return Object.fromEntries(
    Object.entries(stored).filter(
      ([key, value]) => Object.hasOwn(VALID, key) && VALID[key as keyof DeviceSettings](value)
    )
  )
}

function parse(json: string): unknown {
  try {
    return JSON.parse(json)
  } catch {
    return null
  }
}

let cache: { source: string; settings: DeviceSettings } | null = null

/** The same object until something changes, so React can compare it. */
export function deviceSettings(): DeviceSettings {
  const store = storage()
  const json = store?.getItem(KEY) ?? null
  const source =
    json ??
    JSON.stringify({
      theme: store?.getItem(OLD_THEME_KEY) ?? undefined,
      wakeEnabled: store?.getItem(OLD_WAKE_KEY) === 'on'
    })
  if (cache?.source !== source)
    cache = { source, settings: { ...DEFAULT_DEVICE_SETTINGS, ...usable(parse(source)) } }
  return cache.settings
}

const listeners = new Set<() => void>()

export function onDeviceSettingsChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function saveDeviceSettings(changes: Partial<DeviceSettings>): void {
  storage()?.setItem(KEY, JSON.stringify({ ...deviceSettings(), ...changes }))
  listeners.forEach((listener) => listener())
}

/** What the tab Appearance sets. The user's own picture stays, so it can be chosen again. */
const LOOK = [
  'theme',
  'palette',
  'hue',
  'backdrop',
  'backdropBlur',
  'backdropStrength',
  'boxGlass',
  'messageGlass',
  'animations',
  'textSize'
] as const satisfies (keyof DeviceSettings)[]

export function resetLook(): void {
  saveDeviceSettings(Object.fromEntries(LOOK.map((key) => [key, DEFAULT_DEVICE_SETTINGS[key]])))
}

export function resetDeviceSettings(): void {
  // Whoever can reset them is past the tour.
  saveDeviceSettings({ ...DEFAULT_DEVICE_SETTINGS, tourSeen: true })
}
