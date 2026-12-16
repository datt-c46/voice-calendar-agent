import { renderSound, SOUND_NAMES, type SoundName } from '../../src/renderer/src/sounds/effects'

/** Tells two sounds apart by their length and where they cross zero. It also runs in the page, so it stands alone. */
export function soundPrint(samples: Float32Array): string {
  let crossings = 0
  for (let i = 1; i < samples.length; i++) if (samples[i] < 0 !== samples[i - 1] < 0) crossings += i
  return `${samples.length} ${crossings}`
}

/** The sounds of the app by their print, at the rates an audio output may have. */
export const SOUND_PRINTS: Readonly<Record<string, SoundName>> = Object.fromEntries(
  [44_100, 48_000].flatMap((rate) =>
    SOUND_NAMES.map((name) => [soundPrint(renderSound(name, rate)), name])
  )
)
