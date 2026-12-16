import { routeToSpeaker } from '../utils/audioOutput'
import { deviceSettings } from '../utils/deviceSettings'
import { groupOf, renderSound, type SoundName } from './effects'

/** The audio output is let go after this long without a sound: an open one keeps the processor busy. */
const IDLE_MS = 2000
/** A sound that would have to wait longer than this says nothing any more. */
const MAX_WAIT_MS = 1200
/** Between two sounds, so they are heard as two. */
const GAP_MS = 40

interface Output {
  context: AudioContext
  volume: GainNode
  buffers: Map<SoundName, AudioBuffer>
}

let output: Output | null = null
let idleTimer: ReturnType<typeof setTimeout> | undefined
/** When the last of the sounds is over, as `Date.now()`. */
let busyUntil = 0
let sources = new Set<AudioBufferSourceNode>()

function open(): Output {
  if (!output || output.context.state === 'closed') {
    const context = new AudioContext()
    const volume = context.createGain()
    volume.connect(context.destination)
    output = { context, volume, buffers: new Map() }
  }
  return output
}

function bufferOf({ context, buffers }: Output, name: SoundName): AudioBuffer {
  let buffer = buffers.get(name)
  if (!buffer) {
    const samples = renderSound(name, context.sampleRate)
    buffer = context.createBuffer(1, samples.length, context.sampleRate)
    buffer.copyToChannel(samples, 0)
    buffers.set(name, buffer)
  }
  return buffer
}

async function play(name: SoundName): Promise<void> {
  const { soundVolume, speakerId } = deviceSettings()
  if (soundVolume === 0) return
  try {
    const out = open()
    const { context, volume } = out
    const buffer = bufferOf(out, name)
    const startsAt = Math.max(Date.now(), busyUntil)
    busyUntil = startsAt + buffer.duration * 1000 + GAP_MS
    clearTimeout(idleTimer)
    volume.gain.value = soundVolume

    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(volume)
    sources.add(source)
    await routeToSpeaker(context, speakerId)
    await context.resume() // also when it is only just being suspended
    if (!sources.has(source)) return // silenced meanwhile
    const wait = Math.max(0, startsAt - Date.now())
    // Opening the output may have taken its time.
    busyUntil = Math.max(busyUntil, Date.now() + wait + buffer.duration * 1000 + GAP_MS)
    source.onended = () => sources.delete(source)
    source.start(context.currentTime + wait / 1000)
    clearTimeout(idleTimer)
    idleTimer = setTimeout(() => void context.suspend(), busyUntil - Date.now() + IDLE_MS)
  } catch {
    busyUntil = 0 // No audio output: what is on screen says it too.
  }
}

/**
 * Plays a sound of the app, after the one that is playing. `tap`, `on` and `off` only say that something was touched:
 * they are left out when another sound tells more.
 */
export function playSound(name: SoundName): void {
  if (!deviceSettings()[groupOf(name)]) return
  const wait = busyUntil - Date.now()
  const onlyTouch = name === 'tap' || name === 'on' || name === 'off'
  if (wait > (onlyTouch ? 0 : MAX_WAIT_MS)) return
  void play(name)
}

/** Plays it at once, also when its group is turned off: the user wants to know what it sounds like. */
export function previewSound(name: SoundName): void {
  const playing = sources
  sources = new Set()
  for (const source of playing) {
    try {
      source.stop()
    } catch {
      // It had not started yet.
    }
  }
  busyUntil = 0
  void play(name)
}

/** Settles when no sound is playing, so that the voice does not talk over it. */
export async function soundsOver(): Promise<void> {
  for (let wait = busyUntil - Date.now(); wait > 0; wait = busyUntil - Date.now())
    await new Promise((done) => setTimeout(done, wait))
}
