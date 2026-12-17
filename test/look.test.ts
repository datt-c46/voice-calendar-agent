import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { contrast, luminance, mainHue, oklch, type Rgb } from '../src/renderer/src/look/colour'
import { glassOf, neededCover, READABLE } from '../src/renderer/src/look/legibility'
import { hueOf, themeOf } from '../src/renderer/src/look/look'
import { PALETTE_IDS, PALETTES, paletteVars } from '../src/renderer/src/look/palettes'
import { SCENE_IDS, SCENES, sceneUrl } from '../src/renderer/src/look/scenes'
import {
  DEFAULT_DEVICE_SETTINGS,
  deviceSettings,
  resetLook,
  saveDeviceSettings
} from '../src/renderer/src/utils/deviceSettings'
import { en } from '../src/shared/i18n/en'
import { vi } from '../src/shared/i18n/vi'
import { zh } from '../src/shared/i18n/zh'

const css = readFileSync(join(__dirname, '../src/renderer/src/assets/main.css'), 'utf8')
const hex = (value: string): Rgb =>
  [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16)) as unknown as Rgb

/** The colours of main.css as they are written there: light, dark, and dark because the system is. */
const blocks = [
  /^:root \{[^}]*\}/m,
  /^:root\[data-theme='dark'\] \{[^}]*\}/m,
  /:root:not\(\[data-theme='light'\]\) \{[^}]*\}/
].map((block) =>
  Object.fromEntries(
    [...(block.exec(css)?.[0] ?? '').matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map(
      ([, name, value]) => [name, hex(value)]
    )
  )
)
const [light, dark, systemDark] = blocks
const THEMES = { light, dark }
type Theme = keyof typeof THEMES

/** What Chromium makes of an OKLCH colour on an ordinary screen. */
function rgb([l, c, h]: readonly [number, number, number]): Rgb {
  const x = c * Math.cos((h * Math.PI) / 180)
  const y = c * Math.sin((h * Math.PI) / 180)
  const long = (l + 0.3963377774 * x + 0.2158037573 * y) ** 3
  const medium = (l - 0.1055613458 * x - 0.0638541728 * y) ** 3
  const short = (l - 0.0894841775 * x - 1.291485548 * y) ** 3
  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short
  ].map((linear) => {
    const value = Math.min(1, Math.max(0, linear))
    return 255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055)
  }) as unknown as Rgb
}

/** A colour of the app in the palette of a hue: the rule `--turned` of main.css. */
function turned(theme: Theme, name: string, hue: number | null): Rgb {
  const vars = paletteVars(hue)
  const base = THEMES[theme][`base-${name}`]
  if (!base) return THEMES[theme][name]
  const [l, c, h] = oklch(base)
  return rgb([l, c * Number(vars[`--vivid-${theme}`]), h + Number(vars['--turn'])])
}

/** Texts, and what they stand on somewhere in the app. */
const READ: [text: string, on: string][] = [
  ['text', 'bg'],
  ['text', 'surface'],
  ['text', 'primary-soft'],
  ['text-soft', 'bg'],
  ['text-soft', 'surface-muted'],
  ['text-soft', 'primary-soft'],
  ['text-muted', 'bg'],
  ['text-muted', 'surface'],
  ['text-muted', 'surface-muted'],
  ['text-muted', 'surface-raised'],
  ['primary', 'bg'],
  ['primary', 'surface'],
  ['primary', 'surface-raised'],
  ['primary', 'primary-soft'],
  ['on-primary', 'primary'],
  ['on-primary', 'primary-hover'],
  ['kind-list', 'kind-list-soft']
]
const HUES = [...Array(360).keys()]

describe('colour themes', () => {
  it('have the same colours for "dark" and for a system that is dark', () => {
    assert.ok(Object.keys(light).length > 25)
    assert.deepEqual(Object.keys(dark).sort(), Object.keys(light).sort())
    assert.deepEqual(systemDark, dark)
  })

  it('turn every colour that belongs to the palette', () => {
    const based = Object.keys(light).filter((name) => name.startsWith('base-'))
    for (const name of based) {
      const own = name.slice('base-'.length)
      assert.ok(css.includes(`--${own}: oklch(from var(--${name}) var(--turned));`), name)
    }
  })

  it('leave the palette of the app as it is', () => {
    assert.deepEqual(paletteVars(PALETTES.jade), {
      '--turn': '0',
      '--vivid-light': '1.00',
      '--vivid-dark': '1'
    })
    for (const theme of ['light', 'dark'] as const)
      assert.deepEqual(
        turned(theme, 'primary', PALETTES.jade).map(Math.round),
        THEMES[theme]['base-primary']
      )
  })

  it('can be read in every hue, in light and dark', () => {
    for (const theme of ['light', 'dark'] as const)
      for (const hue of [...HUES, null])
        for (const [text, on] of READ) {
          const ratio = contrast(
            luminance(turned(theme, text, hue)),
            luminance(turned(theme, on, hue))
          )
          assert.ok(ratio >= 4.49, `${text} on ${on}, ${theme}, hue ${hue}: ${ratio.toFixed(2)}`)
        }
  })

  it('can be told apart', () => {
    const tones = PALETTE_IDS.map((id) => turned('light', 'primary', PALETTES[id]))
    tones.forEach((one, i) =>
      tones.slice(i + 1).forEach((other, j) => {
        const apart = Math.hypot(...one.map((value, k) => value - other[k]))
        assert.ok(apart > 24, `${PALETTE_IDS[i]} and ${PALETTE_IDS[i + 1 + j]}: ${apart}`)
      })
    )
  })

  it('follow the picture, or the own hue', () => {
    const none = { palette: 'picture', hue: 12, backdrop: 'none', pictureHue: 77 } as const
    assert.equal(hueOf(none, 'light'), PALETTES.jade)
    assert.equal(hueOf({ ...none, backdrop: 'own' }, 'light'), 77)
    assert.equal(hueOf({ ...none, backdrop: 'own', pictureHue: null }, 'light'), null)
    assert.equal(hueOf({ ...none, backdrop: 'sea' }, 'light'), SCENES.sea.hue.light)
    assert.equal(hueOf({ ...none, backdrop: 'sea' }, 'dark'), SCENES.sea.hue.dark)
    assert.equal(hueOf({ ...none, palette: 'own' }, 'dark'), 12)
    assert.equal(hueOf({ ...none, palette: 'stone' }, 'dark'), null)
  })

  it('are light or dark as chosen, or as the system is', () => {
    assert.deepEqual(
      [themeOf('system', true), themeOf('system', false), themeOf('light', true)],
      ['dark', 'light', 'light']
    )
  })
})

/** `count` pixels of each colour. */
const pixels = (count: number, ...colours: Rgb[]): Uint8ClampedArray =>
  new Uint8ClampedArray(
    colours.flatMap((colour) =>
      Array(count)
        .fill([...colour, 255])
        .flat()
    )
  )

describe('boxes over a picture', () => {
  const PICTURES: Rgb[] = [
    [0, 0, 0],
    [255, 255, 255],
    [255, 0, 0],
    [0, 255, 0],
    [0, 0, 255],
    [255, 255, 0],
    [0, 255, 255],
    [255, 0, 255],
    [128, 128, 128],
    [60, 90, 40]
  ]

  it('are solid enough for every text on them, in every palette', () => {
    const BOX = { base: 'bg', texts: ['text', 'text-soft', 'primary-hover'] }
    const OWN = { base: 'primary', texts: ['on-primary'] }
    for (const theme of ['light', 'dark'] as const)
      for (const picture of PICTURES)
        for (const [ground, { base, texts }] of Object.entries({ box: BOX, own: OWN })) {
          const cover = neededCover(pixels(4, picture), theme, ground as 'box' | 'own')
          assert.ok(cover < 1, 'never more than needed')
          for (const hue of [...HUES.filter((one) => one % 10 === 0), null]) {
            const colour = turned(theme, base, hue)
            const behind = luminance(
              picture.map((value, i) => value + (colour[i] - value) * cover) as unknown as Rgb
            )
            for (const text of texts) {
              const ratio = contrast(luminance(turned(theme, text, hue)), behind)
              assert.ok(
                ratio >= 4.5,
                `${text} on ${picture}, ${theme}, hue ${hue}: ${ratio.toFixed(2)}`
              )
            }
          }
        }
  })

  it('get clearer with the setting, and are too clear for their texts only beyond a point', () => {
    for (const needed of [0, 0.3, 0.87, 1])
      for (const strength of [0.1, 0.6, 1]) {
        const steps = [...Array(21).keys()].map((i) => glassOf(i * 5, needed, strength))
        assert.equal(steps[0].cover, 1, 'solid')
        steps.forEach(({ cover, outline }, i) => {
          assert.ok(cover >= 1 - strength - 1e-9, 'never clearer than the picture beside it')
          if (i > 0) assert.ok(cover <= steps[i - 1].cover + 1e-9, 'one way only')
          if (i * 5 <= READABLE) {
            assert.ok(cover >= needed - 1e-9, `${i * 5}%: ${cover}`)
            assert.ok(outline < 1e-9, 'no outline without a need')
          } else assert.equal(outline > 1e-9, cover < needed - 1e-9)
        })
      }
    assert.ok(glassOf(100, 0.9, 1).cover < 0.1, 'as good as clear')
    assert.ok(DEFAULT_DEVICE_SETTINGS.boxGlass <= READABLE)
    assert.ok(DEFAULT_DEVICE_SETTINGS.messageGlass <= READABLE)
    for (const messages of [vi, en, zh])
      assert.ok(messages.settings.appearance.glassHint.includes(`${READABLE}%`))
  })

  it('may be clear where the picture is close to their own colour', () => {
    assert.equal(neededCover(pixels(4, [250, 250, 250]), 'light'), 0)
    assert.equal(neededCover(pixels(4, [10, 12, 20]), 'dark'), 0)
    assert.equal(neededCover(new Uint8ClampedArray(), 'dark'), 0)
  })

  it('count with the worst spot, however small', () => {
    const spot = neededCover(pixels(1, [0, 0, 0]), 'light')
    const sky = pixels(3000, [250, 250, 250])
    assert.equal(neededCover(new Uint8ClampedArray([...sky, 0, 0, 0, 255]), 'light'), spot)
  })
})

describe('the main hue of a picture', () => {
  const near = (hue: number | null, expected: number): void => {
    assert.ok(hue !== null)
    const off = Math.abs(((hue - expected + 540) % 360) - 180)
    assert.ok(off <= 8, `${hue} instead of ${expected}`)
  }

  it('is the one that stands out', () => {
    near(mainHue(pixels(10, [200, 30, 30])), oklch([200, 30, 30])[2])
    near(mainHue(pixels(10, [40, 90, 200], [128, 128, 128], [250, 250, 250])), 262)
    const meadow = new Uint8ClampedArray([
      ...pixels(60, [70, 140, 60]),
      ...pixels(20, [90, 150, 230])
    ])
    near(mainHue(meadow), oklch([70, 140, 60])[2])
  })

  it('is found on both sides of 0 degrees', () => {
    const pinks = [355, 5].map((hue) => rgb([0.6, 0.15, hue]))
    near(mainHue(pixels(20, ...pinks)), 0)
  })

  it('is none in greys', () => {
    assert.equal(mainHue(pixels(5, [0, 0, 0], [128, 128, 128], [255, 255, 255])), null)
    assert.equal(mainHue(new Uint8ClampedArray()), null)
  })
})

describe('ready-made backgrounds', () => {
  it('are well-formed drawings, always the same, in a light and a dark version', () => {
    for (const id of SCENE_IDS) {
      const versions = [false, true].map((isDark) => SCENES[id].draw(isDark))
      assert.notEqual(versions[0], versions[1], id)
      for (const [i, svg] of versions.entries()) {
        assert.equal(svg, SCENES[id].draw(i === 1), `${id} is drawn alike every time`)
        assert.doesNotMatch(svg, /NaN|undefined|Infinity/, id)
        const ids = new Set([...svg.matchAll(/ id="(\w+)"/g)].map(([, name]) => name))
        for (const [, used] of svg.matchAll(/url\(#(\w+)\)/g)) assert.ok(ids.has(used), used)
        const open = [...svg.matchAll(/<(\w+)[^>]*[^/]>/g)].length
        assert.equal(open, [...svg.matchAll(/<\/\w+>/g)].length, `${id} closes what it opens`)
      }
      assert.ok(sceneUrl(id, true).startsWith('data:image/svg+xml,'))
    }
  })
})

describe('the original look', () => {
  const globals = globalThis as { window?: unknown }
  let stored: Map<string, string>
  beforeEach(() => {
    stored = new Map()
    globals.window = {
      localStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => void stored.set(key, value)
      }
    }
  })
  afterEach(() => {
    delete globals.window
  })

  it('comes back without touching the other settings or the own picture', () => {
    saveDeviceSettings({
      theme: 'dark',
      palette: 'own',
      hue: 20,
      backdrop: 'own',
      backdropBlur: 70,
      backdropStrength: 40,
      boxGlass: 10,
      messageGlass: 90,
      animations: false,
      textSize: 130,
      pictureId: 'one',
      pictureHue: 33,
      speak: 'never'
    })
    resetLook()
    assert.deepEqual(deviceSettings(), {
      ...DEFAULT_DEVICE_SETTINGS,
      pictureId: 'one',
      pictureHue: 33,
      speak: 'never'
    })
  })

  it('takes only what can be used', () => {
    const bad = {
      palette: 'pink',
      hue: 360,
      backdrop: 'beach',
      backdropBlur: -1,
      backdropStrength: 101,
      boxGlass: '50',
      messageGlass: 120,
      pictureId: 5,
      pictureHue: 'red',
      animations: 'off'
    }
    stored.set('voice-calendar-device', JSON.stringify(bad))
    assert.deepEqual(deviceSettings(), DEFAULT_DEVICE_SETTINGS)
  })
})
