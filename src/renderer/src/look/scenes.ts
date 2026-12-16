/**
 * The ready-made backgrounds: drawn here, so they need no files and no licence. Each has a version for the light theme
 * and one for the dark theme.
 */
const WIDTH = 1600
const HEIGHT = 1000
/** Drawn larger than its own units: large enough for a full screen. */
const SHOWN = { width: 1920, height: 1200 }

interface Scene {
  /** Its main hue in each theme, for the palette that follows the picture. */
  hue: { light: number; dark: number }
  draw: (dark: boolean) => string
}

type Stop = readonly [at: number, colour: string, opacity?: number]

const round = (value: number): number => Math.round(value * 10) / 10
const stops = (list: readonly Stop[]): string =>
  list
    .map(
      ([at, colour, opacity = 1]) =>
        `<stop offset="${at}" stop-color="${colour}" stop-opacity="${opacity}"/>`
    )
    .join('')
const downwards = (id: string, ...list: Stop[]): string =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops(list)}</linearGradient>`
const glow = (id: string, ...list: Stop[]): string =>
  `<radialGradient id="${id}">${stops(list)}</radialGradient>`
const softness = (id: string, radius: number): string =>
  `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${radius}"/></filter>`
const filled = (id: string, y = 0, height = HEIGHT): string =>
  `<rect y="${y}" width="${WIDTH}" height="${height}" fill="url(#${id})"/>`
const disc = (x: number, y: number, radius: number, fill: string): string =>
  `<circle cx="${x}" cy="${y}" r="${radius}" fill="${fill}"/>`
const picture = (definitions: string, body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${SHOWN.width}" height="${SHOWN.height}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><defs>${definitions}</defs>${body}</svg>`

/** Chance that falls the same way every time: a scene never changes. */
function dice(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return (state - 1) / 2147483646
  }
}

/** Everything under a wavy line from the left edge to the right one. */
function ridge(
  y: number,
  height: number,
  waves: readonly (readonly [frequency: number, amount: number])[],
  shift: number
): string {
  let path = `M0 ${HEIGHT}`
  for (let x = 0; x <= WIDTH; x += 20) {
    const angle = (x / WIDTH) * Math.PI * 2
    const up = waves.reduce(
      (sum, [frequency, amount], i) =>
        sum + amount * Math.sin(frequency * angle + shift * (i + 1) * 1.7),
      0
    )
    path += `L${x} ${round(y - height * up)}`
  }
  return `${path}L${WIDTH} ${HEIGHT}Z`
}

function stars(count: number, seed: number, bottom: number): string {
  const next = dice(seed)
  let out = ''
  for (let i = 0; i < count; i++) {
    const radius = 0.7 + next() ** 4 * 2.1
    out += `<circle cx="${round(next() * WIDTH)}" cy="${round(next() ** 1.15 * bottom)}" r="${round(radius)}" opacity="${round(0.35 + next() * 0.6)}"/>`
  }
  return `<g fill="#fff">${out}</g>`
}

function hills(dark: boolean): string {
  const tones = dark
    ? ['#2c4a66', '#234059', '#1b344b', '#14293c', '#0d1e2d']
    : ['#b9d8d6', '#93c2bd', '#6aa8a0', '#478b81', '#2c6f65']
  const waves = [
    [1.3, 0.5],
    [2.7, 0.3],
    [5.9, 0.13],
    [11.3, 0.05]
  ] as const
  return picture(
    dark
      ? downwards('sky', [0, '#0b1730'], [0.6, '#27456b'], [1, '#5d7f98']) +
          glow('halo', [0, '#fdf6dc', 0.55], [0.35, '#cfe0f0', 0.18], [1, '#cfe0f0', 0])
      : downwards('sky', [0, '#a9dbe6'], [0.55, '#e3f3ea'], [1, '#fdf0d5']) +
          glow('halo', [0, '#fff6d6', 0.95], [0.4, '#ffe7b0', 0.45], [1, '#ffe7b0', 0]),
    filled('sky') +
      (dark ? stars(150, 11, 520) : '') +
      disc(1130, 270, 300, 'url(#halo)') +
      disc(1130, 270, 52, dark ? '#fbf3d9' : '#fffaf0') +
      tones
        .map(
          (tone, i) =>
            `<path d="${ridge(470 + i * 105, 130 - i * 9, waves, 0.6 + i * 1.35)}" fill="${tone}"/>`
        )
        .join('')
  )
}

function sea(dark: boolean): string {
  const next = dice(23)
  const sun = 1010
  const shore = 580
  let glitter = ''
  for (let i = 0; i < 46; i++) {
    const near = i / 46
    const width = (40 + next() * 170) * (0.35 + near)
    const x = sun - width / 2 + (next() - 0.5) * 130 * (0.3 + near)
    glitter += `<rect x="${round(x)}" y="${round(shore + 8 + near ** 1.4 * 400)}" width="${round(width)}" height="${round(2 + near * 5)}" rx="3" opacity="${round(0.75 - near * 0.5)}"/>`
  }
  const swell = [0, 1, 2, 3].map((i) => {
    const waves = [
      [3.1 - i * 0.4, 0.6],
      [7.3 - i, 0.3]
    ] as const
    return `<path d="${ridge(690 + i * 85, 10 + i * 5, waves, i * 2.1 + 0.8)}" fill="${dark ? '#071527' : '#2d6a86'}" opacity="${dark ? 0.28 : 0.16}"/>`
  })
  return picture(
    (dark
      ? downwards('sky', [0, '#131a3a'], [0.5, '#4b3563'], [0.82, '#a8556a'], [1, '#e08a68']) +
        downwards('sea', [0, '#a15a6b'], [0.12, '#54406b'], [0.5, '#1f2c52'], [1, '#0c1830'])
      : downwards('sky', [0, '#8fc7e8'], [0.5, '#f7d9c8'], [0.85, '#ffc79b'], [1, '#ffb487']) +
        downwards('sea', [0, '#ffc9a3'], [0.14, '#a9c4cf'], [0.5, '#64a2bb'], [1, '#3f819f'])) +
      glow('halo', [0, '#fff3d0'], [0.25, '#ffdf9e', 0.6], [1, '#ffcf8a', 0]),
    filled('sky', 0, shore) +
      (dark ? stars(70, 31, 260) : '') +
      disc(sun, 545, 330, 'url(#halo)') +
      disc(sun, 545, 72, '#fff6dd') +
      filled('sea', shore, HEIGHT - shore) +
      `<g fill="#fff3d6">${glitter}</g>` +
      swell.join('')
  )
}

/** Clouds by day, the Milky Way by night. */
function sky(dark: boolean): string {
  if (dark)
    return picture(
      downwards('sky', [0, '#070d24'], [0.55, '#16244d'], [1, '#34497d']) +
        glow('milk', [0, '#8fa6e8', 0.42], [0.5, '#6d7fd0', 0.16], [1, '#6d7fd0', 0]) +
        glow('halo', [0, '#fffbe8', 0.75], [0.3, '#dfe6ff', 0.22], [1, '#dfe6ff', 0]),
      filled('sky') +
        '<g transform="rotate(-28 800 400)" fill="url(#milk)"><ellipse cx="800" cy="400" rx="1150" ry="210"/><ellipse cx="900" cy="380" rx="700" ry="90"/></g>' +
        stars(420, 7, HEIGHT) +
        disc(1280, 210, 230, 'url(#halo)') +
        disc(1280, 210, 46, '#fdf8e4')
    )
  const next = dice(5)
  const cloud = (x: number, y: number, size: number, opacity: number): string => {
    let puffs = ''
    for (let i = 0; i < 9; i++) {
      const up = Math.sin((i / 8) * Math.PI) * 46
      puffs += `<ellipse cx="${round((i - 4) * 46 + (next() - 0.5) * 30)}" cy="${round(next() * 18 - up)}" rx="${round(64 + next() * 34)}" ry="${round(40 + next() * 24)}"/>`
    }
    return `<g transform="translate(${x} ${y}) scale(${size})" opacity="${opacity}" filter="url(#soft)" fill="#fff">${puffs}<ellipse cx="0" cy="34" rx="270" ry="30"/></g>`
  }
  return picture(
    downwards('sky', [0, '#5aa9e6'], [0.5, '#a7d3f3'], [1, '#e9f5fb']) + softness('soft', 14),
    filled('sky') +
      cloud(330, 250, 1.15, 0.95) +
      cloud(1120, 170, 0.8, 0.8) +
      cloud(1330, 470, 1.35, 0.95) +
      cloud(640, 560, 0.95, 0.8) +
      cloud(160, 760, 1.5, 0.9) +
      cloud(980, 840, 1.7, 0.95)
  )
}

function silk(dark: boolean): string {
  const bands = dark
    ? [
        ['#4a2f86', '#7a3f9a'],
        ['#34358f', '#5b3fa6'],
        ['#1f4a96', '#3f46ad'],
        ['#146a86', '#2757a8'],
        ['#0e5c62', '#16748f'],
        ['#0a3942', '#105864']
      ]
    : [
        ['#ffd9e6', '#ffc3d6'],
        ['#f3c8ee', '#dcb4f2'],
        ['#cdbef8', '#b0b3f8'],
        ['#aecbfa', '#92b6f6'],
        ['#a5dcf5', '#84c6ee'],
        ['#b6ede6', '#8fdcd9']
      ]
  let definitions =
    (dark
      ? downwards('sky', [0, '#2a1a52'], [1, '#120f2e'])
      : downwards('sky', [0, '#fff3ec'], [1, '#ffe2e6'])) + softness('soft', 22)
  let body = filled('sky')
  bands.forEach(([from, to], i) => {
    const turn = i * 0.9
    const y = (by: number): number => round(210 + i * 130 + by)
    const band = `M-40 ${y(120 + 40 * Math.sin(turn))}C300 ${y(60 * Math.cos(turn) - 170)} 560 ${y(250 + 30 * Math.sin(turn * 2))} 860 ${y(60)}S1380 ${y(70 * Math.sin(turn) - 150)} 1640 ${y(30 + 50 * Math.cos(turn * 1.3))}V1040H-40Z`
    definitions += `<linearGradient id="band${i}" x1="0" y1="0" x2="1" y2="0.6">${stops([
      [0, from],
      [1, to]
    ])}</linearGradient>`
    body +=
      `<path d="${band}" transform="translate(0 -14)" fill="${dark ? '#05030f' : '#8a7bb0'}" opacity="${dark ? 0.5 : 0.28}" filter="url(#soft)"/>` +
      `<path d="${band}" fill="url(#band${i})"/>`
  })
  return picture(definitions, body)
}

function leaves(dark: boolean): string {
  const next = dice(41)
  const tones = dark
    ? ['#1f4d38', '#286246', '#17402f', '#347552', '#123426']
    : ['#a9d8b0', '#8cc79a', '#c3e6c4', '#74b587', '#d6efd2']
  const vein = dark ? ['#8fd3a8', 0.18] : ['#ffffff', 0.5]
  const leaf = (x: number, y: number, turn: number, size: number): string =>
    `<g transform="translate(${x} ${y}) rotate(${round(turn)}) scale(${round(size)})"><path d="M0 0C46 -40 64 -122 0 -230C-64 -122 -46 -40 0 0Z" fill="${tones[Math.floor(next() * tones.length)]}"/><path d="M0 4V-214M0 -40L30 -74M0 -40L-30 -74M0 -84L37 -122M0 -84L-37 -122M0 -130L28 -164M0 -130L-28 -164" stroke="${vein[0]}" stroke-opacity="${vein[1]}" stroke-width="2.4" fill="none" stroke-linecap="round"/></g>`
  const branch = (x: number, y: number, turn: number, count: number, size: number): string => {
    let out = ''
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) / 2) * (150 / count) + (next() - 0.5) * 10
      out += leaf(x, y, turn + spread, size * (0.8 + next() * 0.5))
    }
    return out
  }
  return picture(
    dark
      ? downwards('sky', [0, '#0d2a20'], [1, '#081b16'])
      : downwards('sky', [0, '#f3faee'], [1, '#e2f3e4']),
    filled('sky') +
      branch(-30, 1010, 35, 9, 2) +
      branch(1640, -20, 215, 9, 1.9) +
      branch(1630, 1030, -38, 8, 1.6) +
      branch(-40, -30, 140, 7, 1.35) +
      branch(820, 1070, 0, 7, 1.1) +
      branch(700, -70, 180, 6, 0.9)
  )
}

function aurora(dark: boolean): string {
  const next = dice(97)
  const veil = (
    y: number,
    height: number,
    colour: string,
    sway: number,
    opacity: number
  ): string => {
    let out = ''
    for (let i = 0; i < 60; i++) {
      const width = 40 + next() * 30
      const foot = y + Math.sin(i / 7 + sway) * 80 + Math.sin(i / 3.1 + sway * 2) * 24
      out += `<rect x="${i * 28 - 20}" y="${round(foot - height * (0.7 + next() * 0.5))}" width="${round(width)}" height="${round(height * 1.25)}" opacity="${round((0.35 + next() * 0.65) * opacity)}"/>`
    }
    return `<g fill="url(#${colour})" filter="url(#soft)">${out}</g>`
  }
  const curtain = (id: string, colour: string): string =>
    downwards(
      id,
      [0, colour, 0],
      [0.55, colour, dark ? 0.55 : 0.5],
      [0.86, colour, dark ? 0.95 : 0.8],
      [1, colour, 0]
    )
  const far = [
    [1.1, 0.5],
    [3.3, 0.3],
    [9.7, 0.1],
    [23, 0.05]
  ] as const
  const near = [
    [1.7, 0.5],
    [4.3, 0.3],
    [13, 0.12]
  ] as const
  return picture(
    (dark
      ? downwards('sky', [0, '#050b1f'], [0.6, '#0c2336'], [1, '#1a4450'])
      : downwards('sky', [0, '#eaf2ff'], [0.6, '#f1fbf6'], [1, '#fff6ef'])) +
      softness('soft', 16) +
      curtain('green', dark ? '#3be8a0' : '#8fe6c4') +
      curtain('violet', dark ? '#8d6bf2' : '#c9b8fa') +
      curtain('blue', dark ? '#2fc5dd' : '#a8dcf5'),
    filled('sky') +
      (dark ? stars(190, 3, 620) : '') +
      veil(330, 300, 'violet', 1.3, 0.75) +
      veil(470, 330, 'blue', 2.6, 0.6) +
      veil(560, 380, 'green', 0.2, 0.95) +
      `<path d="${ridge(850, 70, far, 1.9)}" fill="${dark ? '#06141d' : '#cfe3e3'}"/>` +
      `<path d="${ridge(925, 46, near, 4.2)}" fill="${dark ? '#030b11' : '#b4d2d2'}"/>`
  )
}

export const SCENES = {
  silk: { hue: { light: 290, dark: 275 }, draw: silk },
  hills: { hue: { light: 185, dark: 245 }, draw: hills },
  sea: { hue: { light: 235, dark: 300 }, draw: sea },
  sky: { hue: { light: 245, dark: 270 }, draw: sky },
  leaves: { hue: { light: 150, dark: 160 }, draw: leaves },
  aurora: { hue: { light: 165, dark: 165 }, draw: aurora }
} as const satisfies Record<string, Scene>

export type SceneId = keyof typeof SCENES
export const SCENE_IDS = Object.keys(SCENES) as SceneId[]

const urls = new Map<string, string>()

/** The scene as an address an image can be loaded from. */
export function sceneUrl(id: SceneId, dark: boolean): string {
  const key = `${id} ${dark}`
  let url = urls.get(key)
  if (url === undefined) {
    url = `data:image/svg+xml,${encodeURIComponent(SCENES[id].draw(dark))}`
    urls.set(key, url)
  }
  return url
}
