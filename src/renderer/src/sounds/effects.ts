import type { MessageKind } from '../utils/messageKind'

/**
 * The sounds of the app. All come from one scale (A major pentatonic) and a few timbres, so they belong together, and
 * each has a shape of its own: what begins goes up, what ends goes down, a question stays open, a problem is low.
 */
export const SOUND_NAMES = [
  'reply',
  'created',
  'updated',
  'deleted',
  'question',
  'problem',
  'sent',
  'tap',
  'on',
  'off',
  'cloud',
  'local',
  'listening',
  'waiting'
] as const
export type SoundName = (typeof SOUND_NAMES)[number]

/** The sounds that are turned on and off together, as in the settings. */
export const SOUND_GROUPS = {
  answerSounds: ['reply', 'created', 'updated', 'deleted', 'question', 'problem'],
  touchSounds: ['sent', 'tap', 'on', 'off', 'cloud', 'local'],
  chimes: ['listening', 'waiting']
} as const satisfies Record<string, readonly SoundName[]>
export type SoundGroup = keyof typeof SOUND_GROUPS

export function groupOf(name: SoundName): SoundGroup {
  const groups = Object.entries(SOUND_GROUPS) as [SoundGroup, readonly SoundName[]][]
  return groups.find(([, names]) => names.includes(name))![0]
}

/** What an answer of the assistant sounds like. */
export function soundOf(kind: MessageKind | undefined): SoundName {
  switch (kind) {
    case 'created':
    case 'updated':
    case 'deleted':
    case 'question':
      return kind
    case 'attention':
    case 'problem':
      return 'problem'
    default:
      return 'reply'
  }
}

interface Timbre {
  /** Multiple of the note's pitch, loudness, and how long it rings compared with the note. */
  partials: readonly (readonly [ratio: number, level: number, ring: number])[]
  /** Seconds until a note is at its loudest. */
  attack: number
}

const BELL: Timbre = {
  partials: [
    [1, 1, 1],
    [2, 0.24, 0.6],
    [3, 0.09, 0.35],
    [5.4, 0.05, 0.12]
  ],
  attack: 0.004
}
const SOFT: Timbre = {
  partials: [
    [1, 1, 1],
    [2, 0.12, 0.5]
  ],
  attack: 0.006
}
const DULL: Timbre = {
  partials: [
    [1, 1, 1],
    [3, 0.3, 0.6],
    [5, 0.1, 0.35]
  ],
  attack: 0.006
}
/** Two voices slightly apart, coming in slowly. */
const AIR: Timbre = {
  partials: [
    [1, 0.55, 1],
    [1.007, 0.55, 1],
    [2, 0.12, 0.7]
  ],
  attack: 0.07
}

interface Note {
  /** Seconds after the start of the sound. */
  at: number
  hz: number
  /** Slides to this pitch within the first `slide` seconds. */
  to?: number
  slide?: number
  /** Seconds until it has died away. */
  ring: number
}

const A3 = 220
const E4 = 329.63
const A4 = 440
const B4 = 493.88
const CS5 = 554.37
const E5 = 659.26
const A5 = 880
const B5 = 987.77
const CS6 = 1108.73
const E6 = 1318.51
const FS6 = 1479.98
const A6 = 1760

const run = (pitches: readonly number[], step: number, ring: number, last = ring): Note[] =>
  pitches.map((hz, i) => ({ at: i * step, hz, ring: i === pitches.length - 1 ? last : ring }))

/** `level`: loudness, set so that they all seem about equally loud and a touch stays in the background. */
const SOUNDS: Readonly<Record<SoundName, { timbre: Timbre; level: number; notes: Note[] }>> = {
  reply: { timbre: BELL, level: 0.22, notes: [{ at: 0, hz: A5, ring: 0.42 }] },
  created: { timbre: BELL, level: 0.155, notes: run([A5, CS6, E6], 0.085, 0.22, 0.38) },
  updated: { timbre: BELL, level: 0.175, notes: run([B5, CS6, B5], 0.085, 0.16, 0.3) },
  deleted: { timbre: SOFT, level: 0.27, notes: run([E5, CS5, A4], 0.085, 0.16, 0.28) },
  question: { timbre: BELL, level: 0.175, notes: run([CS6, FS6], 0.15, 0.2, 0.34) },
  problem: { timbre: DULL, level: 0.62, notes: run([A3, A3], 0.15, 0.16, 0.24) },
  sent: { timbre: SOFT, level: 0.27, notes: [{ at: 0, hz: A4, to: A5, slide: 0.09, ring: 0.16 }] },
  tap: { timbre: SOFT, level: 0.11, notes: [{ at: 0, hz: E6, ring: 0.045 }] },
  on: { timbre: SOFT, level: 0.11, notes: run([E6, A6], 0.05, 0.06, 0.09) },
  off: { timbre: SOFT, level: 0.11, notes: run([A6, E6], 0.05, 0.06, 0.09) },
  cloud: { timbre: AIR, level: 0.34, notes: [{ at: 0, hz: A5, to: A6, slide: 0.2, ring: 0.5 }] },
  local: { timbre: SOFT, level: 0.24, notes: run([E4, A4], 0.11, 0.22, 0.34) },
  listening: { timbre: SOFT, level: 0.22, notes: run([E5, A5], 0.09, 0.14, 0.18) },
  waiting: { timbre: SOFT, level: 0.26, notes: run([E5, B4], 0.09, 0.14, 0.18) }
}

/** A note is this much quieter at the end of its ring: 60 dB. */
const FADE = Math.log(1000)
/** The last seconds of a sound go down to silence, so it does not end with a click. */
const RELEASE = 0.01

/** The turns of a tone since its start; a slide goes by equal steps of pitch, not of frequency. */
function turns({ hz, to = hz, slide = 0 }: Note, t: number): number {
  if (to === hz || slide === 0) return hz * t
  const bend = Math.log(to / hz) / slide
  const sliding = Math.min(t, slide)
  return (hz * (Math.exp(bend * sliding) - 1)) / bend + to * (t - sliding)
}

/** The samples of a sound, between -1 and 1. */
export function renderSound(name: SoundName, sampleRate: number): Float32Array<ArrayBuffer> {
  const { timbre, level, notes } = SOUNDS[name]
  const seconds = Math.max(...notes.map(({ at, ring }) => at + ring))
  const samples = new Float32Array(Math.ceil(seconds * sampleRate))
  for (const note of notes) {
    const first = Math.round(note.at * sampleRate)
    const count = Math.min(Math.ceil(note.ring * sampleRate), samples.length - first)
    for (const [ratio, loudness, ring] of timbre.partials) {
      // Above half the sample rate a tone would come back as another one.
      if (Math.max(note.hz, note.to ?? 0) * ratio >= sampleRate / 2) continue
      for (let i = 0; i < count; i++) {
        const t = i / sampleRate
        const rise = t < timbre.attack ? (1 - Math.cos((Math.PI * t) / timbre.attack)) / 2 : 1
        samples[first + i] +=
          level *
          loudness *
          rise *
          Math.exp((-FADE * t) / (note.ring * ring)) *
          Math.sin(2 * Math.PI * ratio * turns(note, t))
      }
    }
  }
  const release = Math.round(RELEASE * sampleRate)
  for (let i = 1; i <= release; i++) samples[samples.length - i] *= (i - 1) / release
  return samples
}
