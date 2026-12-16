/**
 * Every palette is the one in main.css with its hue turned. How light each colour is stays, so text is as easy to read
 * in all of them.
 */
/** The hue of that palette, in degrees of OKLCH: 29 is red, 142 green, 264 blue. */
const JADE = 185

/** null: greys. */
export type Hue = number | null

export const PALETTES = {
  jade: JADE,
  leaf: 150,
  ocean: 240,
  indigo: 272,
  lavender: 300,
  rose: 350,
  honey: 72,
  stone: null
} as const satisfies Record<string, Hue>

export type PaletteId = keyof typeof PALETTES
export const PALETTE_IDS = Object.keys(PALETTES) as PaletteId[]

export type PaletteVars = Record<'--turn' | '--vivid-light' | '--vivid-dark', string>

/** What turns the colours of main.css into the palette of a hue. */
export function paletteVars(hue: Hue): PaletteVars {
  if (hue === null) return { '--turn': '0', '--vivid-light': '0.12', '--vivid-dark': '0.12' }
  const turn = ((hue - JADE + 540) % 360) - 180
  // Dark greens and teals cannot be much livelier than jade is; the other hues would look dull beside them.
  const vivid = 1 + 0.45 * Math.min(1, Math.max(0, (Math.abs(turn) - 28) / 50))
  return { '--turn': String(turn), '--vivid-light': vivid.toFixed(2), '--vivid-dark': '1' }
}
