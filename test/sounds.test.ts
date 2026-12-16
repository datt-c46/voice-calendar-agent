/** The sounds of the app as numbers: nobody hears them here, so what can be measured about them is. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { before, describe, it } from 'node:test'
import * as ort from 'onnxruntime-web'
import {
  groupOf,
  renderSound,
  SOUND_GROUPS,
  SOUND_NAMES,
  soundOf,
  type SoundName
} from '../src/renderer/src/sounds/effects'

const RATE = 48_000
const peakOf = (samples: Float32Array): number =>
  samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0)

/** How sensitive the ear is to a frequency, compared with 1 kHz (A-weighting). */
function ear(hz: number): number {
  const f = hz ** 2
  const response =
    (12194 ** 2 * f ** 2) /
    ((f + 20.6 ** 2) * Math.sqrt((f + 107.7 ** 2) * (f + 737.9 ** 2)) * (f + 12194 ** 2))
  return response * 1.2589
}

/** Loudness in dB as the ear weighs it, of the whole sound heard within 125 ms. */
function loudness(samples: Float32Array): number {
  const step = 4
  let energy = 0
  for (let hz = 60; hz < 9000; hz += step) {
    // Goertzel: how much of this frequency there is.
    const turn = 2 * Math.cos((2 * Math.PI * hz) / RATE)
    let last = 0
    let before = 0
    for (const sample of samples) [before, last] = [last, sample + turn * last - before]
    energy += (last ** 2 + before ** 2 - turn * last * before) * ear(hz) ** 2
  }
  return 10 * Math.log10((2 * energy * step) / RATE ** 2 / 0.125)
}

/** The pitch in the middle of each tenth of a sound, from how often it crosses zero. */
function crossings(samples: Float32Array): string {
  const length = Math.floor(samples.length / 10)
  return Array.from({ length: 10 }, (_, part) => {
    const piece = samples.subarray(part * length, (part + 1) * length)
    return piece.reduce((count, v, i) => count + Number(i > 0 && v < 0 !== piece[i - 1] < 0), 0)
  }).join(' ')
}

describe('sounds', () => {
  it('each belong to one group', () => {
    const grouped = Object.values(SOUND_GROUPS).flat()
    assert.deepEqual([...grouped].sort(), [...SOUND_NAMES].sort())
    assert.equal(groupOf('created'), 'answerSounds')
    assert.equal(groupOf('tap'), 'touchSounds')
    assert.equal(groupOf('waiting'), 'chimes')
  })

  it('are short, clean at both ends and never too loud', () => {
    for (const name of SOUND_NAMES)
      for (const rate of [16_000, 44_100, RATE]) {
        const samples = renderSound(name, rate)
        const seconds = samples.length / rate
        assert.ok(seconds < (name === 'tap' ? 0.05 : 0.6), `${name}: ${seconds} s`)
        assert.equal(samples[0], 0, name)
        assert.equal(Math.abs(samples.at(-1)!), 0, name)
        assert.ok(peakOf(samples) < 0.5, `${name}: ${peakOf(samples)}`)
        assert.ok(samples.every(Number.isFinite), name)
        // A jump from one sample to the next would be heard as a click.
        const jump = Math.max(...samples.slice(1).map((v, i) => Math.abs(v - samples[i])))
        assert.ok(jump < 0.2, `${name} at ${rate}: ${jump}`)
      }
  })

  it('are about equally loud within a group, a touch far below an answer', () => {
    const loud = Object.fromEntries(
      SOUND_NAMES.map((name) => [name, loudness(renderSound(name, RATE))])
    ) as Record<SoundName, number>
    for (const name of SOUND_GROUPS.answerSounds)
      assert.ok(Math.abs(loud[name] - loud.reply) < 1.5, `${name}: ${loud[name]}`)
    assert.ok(Math.abs(loud.listening - loud.waiting) < 1.5)
    assert.ok(Math.abs(loud.on - loud.off) < 1.5)
    assert.ok(Math.abs(loud.cloud - loud.local) < 1.5)
    assert.ok(loud.tap < loud.reply - 15, `tap: ${loud.tap}`)
    assert.ok(loud.sent < loud.reply - 4, `sent: ${loud.sent}`)
  })

  it('are all different', () => {
    const shapes = SOUND_NAMES.map((name) => crossings(renderSound(name, RATE)))
    assert.equal(new Set(shapes).size, SOUND_NAMES.length)
  })

  it('tell what the answer is', () => {
    assert.equal(soundOf('created'), 'created')
    assert.equal(soundOf('updated'), 'updated')
    assert.equal(soundOf('deleted'), 'deleted')
    assert.equal(soundOf('question'), 'question')
    assert.equal(soundOf('attention'), 'problem')
    assert.equal(soundOf('problem'), 'problem')
    for (const kind of ['list', 'availability', 'chat', 'done', 'cancelled', 'answered'] as const)
      assert.equal(soundOf(kind), 'reply')
    assert.equal(soundOf(undefined), 'reply')
  })
})

/** The detector that decides when the user speaks (useVoiceActivity.ts), fed with the sounds of the app. */
describe('speech detector', () => {
  const DIST = new URL('../node_modules/@ricky0123/vad-web/dist/', import.meta.url)
  const FRAME = 1536
  let model: ort.InferenceSession

  before(async () => {
    ort.env.wasm.numThreads = 1
    model = await ort.InferenceSession.create(
      await readFile(new URL('silero_vad_legacy.onnx', DIST))
    )
  })

  /** The highest chance of speech in any frame, with half a second of silence after the sound. */
  async function chance(sound: Float32Array): Promise<number> {
    const heard = new Float32Array(Math.ceil((sound.length + 8000) / FRAME) * FRAME)
    heard.set(sound)
    const zeros = (): ort.Tensor => new ort.Tensor('float32', new Float32Array(128), [2, 1, 64])
    let [h, c] = [zeros(), zeros()]
    let highest = 0
    for (let at = 0; at < heard.length; at += FRAME) {
      const out = await model.run({
        input: new ort.Tensor('float32', heard.slice(at, at + FRAME), [1, FRAME]),
        sr: new ort.Tensor('int64', [16000n]),
        h,
        c
      })
      ;[h, c] = [out.hn as ort.Tensor, out.cn as ort.Tensor]
      highest = Math.max(highest, Number(out.output.data[0]))
    }
    return highest
  }

  it('takes none of them for the user', async () => {
    for (const name of SOUND_NAMES)
      for (const volume of [1, 0.3]) {
        const heard = renderSound(name, 16_000).map((sample) => sample * volume)
        const found = await chance(heard)
        assert.ok(found < 0.35, `${name} at ${volume}: ${found}`)
      }
  })
})
