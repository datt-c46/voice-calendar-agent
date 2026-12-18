/** The answers read aloud and the sounds of the app, against stand-ins for the browser's audio. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'node:test'
import type { TtsFallback } from '../src/shared/backend'
import { text } from '../src/shared/i18n'
import type { PiperSynthesizeRequest } from '../src/shared/ipc'
import { createMockResponseStream } from '../src/renderer/src/services/streaming'
import { PiperTtsProvider } from '../src/renderer/src/services/tts/piperProvider'
import { TextToSpeechService } from '../src/renderer/src/services/tts/ttsService'
import { playSound, previewSound, soundsOver } from '../src/renderer/src/sounds/player'
import { saveDeviceSettings } from '../src/renderer/src/utils/deviceSettings'
import { SOUND_PRINTS, soundPrint } from './helpers/soundPrint'

const globals = globalThis as Record<string, unknown>
const SAVED = ['window', 'AudioContext', 'Audio', 'URL'].map((key) => [key, globals[key]] as const)
const PIPER = 'vi_VN-vais'
const GEMINI = 'gemini-Kore'

let played: string[]
let asked: PiperSynthesizeRequest[]
let voiceId: string
/** Why the server's Piper stood in for the chosen Gemini voice; undefined: the chosen voice spoke. */
let fallback: TtsFallback | undefined
let unplugged: Set<string>
/** The sounds of the app, and when each started, in seconds on the clock of the output. */
let sounds: { name: string; at: number; volume: number; speaker: string }[]
let cut: number
/** Closes the output that the sounds of the app go to. */
let closeOutput: () => void
/** Playback ends by itself; false: it goes on until it is stopped. */
let ends: boolean
/** What cannot play anything: an audio element, which tells so before or after it is asked to play, or Web Audio. */
let broken: ('early element' | 'element' | 'web audio')[]
/** How many voices had been asked for when each voice played through Web Audio was over. */
let askedAtEnd: number[]

/** `setSinkId` of both kinds of players. */
class Player {
  sinkId = ''
  async setSinkId(id: string): Promise<void> {
    if (unplugged.has(id)) throw new Error('NotFoundError')
    this.sinkId = id
  }
}

class FakeContext extends Player {
  state = 'running'
  sampleRate = 48_000
  private readonly opened = performance.now()
  get currentTime(): number {
    return (performance.now() - this.opened) / 1000
  }
  destination = {}
  async decodeAudioData(): Promise<object> {
    if (broken.includes('web audio')) throw new Error('EncodingError')
    return {}
  }
  suspend = async (): Promise<void> => void (this.state = 'suspended')
  resume = async (): Promise<void> => void (this.state = 'running')
  createGain(): object {
    this.lastGain = { value: 1 }
    return { gain: this.lastGain, connect: (next: object) => next }
  }
  lastGain = { value: 1 }
  createBuffer(_channels: number, length: number, rate: number): object {
    const buffer = { duration: length / rate, name: '' }
    return Object.assign(buffer, {
      copyToChannel: (samples: Float32Array) => {
        buffer.name = SOUND_PRINTS[soundPrint(samples)]
      }
    })
  }
  createBufferSource(): object {
    const source = {
      buffer: null as { name?: string; duration: number } | null,
      onended: null as (() => void) | null,
      connect: () => undefined,
      start: (at: number) => {
        const { value: volume } = this.lastGain
        const name = source.buffer?.name
        if (name) {
          closeOutput = () => void (this.state = 'closed')
          sounds.push({ name, at, volume, speaker: this.sinkId })
          const over = at + source.buffer!.duration - this.currentTime
          setTimeout(() => source.onended?.(), over * 1000)
          return
        }
        played.push(`web audio, volume ${volume}, speaker "${this.sinkId}"`)
        if (ends)
          setImmediate(() => {
            askedAtEnd.push(asked.length)
            source.onended?.()
          })
      },
      stop: () => {
        if (source.buffer?.name) cut++
        else setImmediate(() => source.onended?.())
      }
    }
    return source
  }
}

class FakeAudio extends Player {
  volume = 1
  playbackRate = 1
  defaultPlaybackRate = 1
  preservesPitch = false
  currentTime = 0
  onplay: (() => void) | null = null
  onended: (() => void) | null = null
  onerror: (() => void) | null = null
  private interrupt: ((error: Error) => void) | null = null
  override async setSinkId(id: string): Promise<void> {
    if (broken.includes('early element')) this.onerror?.()
    return super.setSinkId(id)
  }
  async play(): Promise<void> {
    if (broken.includes('element')) {
      setImmediate(() => this.onerror?.())
      throw new Error('NotSupportedError')
    }
    if (!ends)
      return new Promise((_resolve, reject) => {
        this.interrupt = reject
      })
    this.onplay?.()
    played.push(
      `element, speed ${this.playbackRate}, pitch kept ${this.preservesPitch}, volume ${this.volume}, speaker "${this.sinkId}"`
    )
    setImmediate(() => this.onended?.())
  }
  pause(): void {
    const interrupt = this.interrupt
    if (interrupt) setImmediate(() => interrupt(new Error('AbortError')))
  }
}

beforeEach(() => {
  played = []
  sounds = []
  cut = 0
  asked = []
  voiceId = PIPER
  fallback = undefined
  unplugged = new Set()
  broken = []
  askedAtEnd = []
  ends = true
  const stored = new Map<string, string>()
  globals.AudioContext = FakeContext
  globals.Audio = FakeAudio
  globals.URL = Object.assign(Object.create(URL), {
    createObjectURL: () => 'blob:x',
    revokeObjectURL: () => undefined
  })
  globals.window = {
    AudioContext: FakeContext,
    setTimeout,
    localStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value)
    },
    api: {
      getPiperStatus: async () => ({ isAvailable: true }),
      getPiperVoices: async () => [{ id: PIPER, name: 'VAIS', lang: 'vi_VN' }],
      piperSynthesize: async (request: PiperSynthesizeRequest) => {
        asked.push(request)
        return {
          audioBase64: 'UklGRg==',
          mimeType: 'audio/wav',
          voiceId,
          ...(fallback && { fallback })
        }
      }
    }
  }
})
afterEach(() => {
  for (const [key, value] of SAVED) globals[key] = value
})

describe('sound of the answers', () => {
  it('follows the settings of this machine; the server speeds its own voices up', async () => {
    saveDeviceSettings({ speechRate: 1.25, speechVolume: 0.4, speakerId: 'usb' })
    await new TextToSpeechService().speak('Xin chào.')
    assert.deepEqual(asked, [{ text: 'Xin chào.', language: 'vi', rate: 1.25 }])
    assert.deepEqual(played, ['web audio, volume 0.4, speaker "usb"'])
  })

  it("speeds Gemini's voices up here, at the same pitch, as the server cannot", async () => {
    voiceId = GEMINI
    saveDeviceSettings({ speechRate: 1.25, speechVolume: 0.4, speakerId: 'usb' })
    await new TextToSpeechService().speak('Xin chào.')
    assert.deepEqual(played, ['element, speed 1.25, pitch kept true, volume 0.4, speaker "usb"'])
    played = []
    saveDeviceSettings({ speechRate: 1 })
    await new TextToSpeechService().speak('Xin chào.')
    assert.deepEqual(played, ['web audio, volume 0.4, speaker "usb"'])
  })

  it('may be played from memory by the page', () => {
    const page = readFileSync(join(__dirname, '../src/renderer/index.html'), 'utf8')
    assert.match(page, /media-src [^;"]*blob:/)
  })

  it('is heard at its own speed when it cannot be played faster, and never waits for ever', async () => {
    voiceId = GEMINI
    saveDeviceSettings({ speechRate: 1.25, speechVolume: 0.4, speakerId: 'usb' })
    for (const one of ['early element', 'element'] as const) {
      broken = [one]
      played = []
      let ended = 0
      await new TextToSpeechService().speak('Xin chào.', { onEnd: () => ended++ })
      assert.deepEqual(played, ['web audio, volume 0.4, speaker "usb"'], one)
      assert.equal(ended, 1, one)

      broken = [one, 'web audio']
      played = []
      const provider = new PiperTtsProvider()
      await provider.speak('Xin chào.', { rate: 1.25, speakerId: 'usb', onEnd: () => ended++ })
      assert.deepEqual(played, [], one)
      assert.equal(ended, 2, one)
      assert.equal(provider.isSpeaking(), false, one)
    }
  })

  it('asks for an online voice of each next sentence while the one before it is heard', async () => {
    for (const [voice, atEnd] of [
      [GEMINI, [2, 3, 3]],
      [PIPER, [1, 2, 3]]
    ] as const) {
      voiceId = voice
      asked = []
      askedAtEnd = []
      await new TextToSpeechService().speak('Câu một. Câu hai. Câu ba.')
      assert.deepEqual(
        asked.map(({ text }) => text),
        ['Câu một.', 'Câu hai.', 'Câu ba.'],
        voice
      )
      assert.deepEqual(askedAtEnd, atEnd, voice)
    }
    assert.equal(played.length, 6)
  })

  it('forgets the voice it got ready when it is stopped, and asks again for one that failed', async () => {
    voiceId = GEMINI
    const tts = new TextToSpeechService()
    ends = false
    const first = tts.speak('Câu một. Câu hai.')
    for (let i = 0; i < 100 && asked.length < 2; i++) await new Promise((r) => setTimeout(r, 5))
    tts.stop()
    await first
    ends = true
    await tts.speak('Câu hai.')
    assert.deepEqual(
      asked.map(({ text }) => text),
      ['Câu một.', 'Câu hai.', 'Câu hai.']
    )
    assert.equal(played.length, 2)

    asked = []
    played = []
    const api = (globals.window as { api: Record<string, unknown> }).api
    const synthesize = api.piperSynthesize as (request: PiperSynthesizeRequest) => Promise<unknown>
    let failures = 1
    api.piperSynthesize = async (request: PiperSynthesizeRequest) => {
      if (request.text !== 'Câu hai.' || failures-- <= 0) return synthesize(request)
      asked.push(request)
      throw new Error('TTS_UNAVAILABLE')
    }
    await tts.speak('Câu một. Câu hai.')
    assert.deepEqual(
      asked.map(({ text }) => text),
      ['Câu một.', 'Câu hai.', 'Câu hai.']
    )
    assert.equal(played.length, 2)
  })

  it('comes from the default speaker when the chosen one was unplugged', async () => {
    unplugged.add('usb')
    for (const voice of [PIPER, GEMINI]) {
      voiceId = voice
      await new PiperTtsProvider().speak('Xin chào.', { speakerId: 'usb', rate: 1.5 })
    }
    assert.equal(played.length, 2)
    for (const line of played) assert.match(line, /speaker ""$/)
  })

  it('tells which voice really spoke', async () => {
    const heard: string[] = []
    await new TextToSpeechService().speak('Xin chào.', { onVoice: (id) => heard.push(id) })
    assert.deepEqual(heard, [PIPER])
  })

  it('tells why Piper spoke when it stood in for the chosen Gemini voice', async () => {
    const heard: [string, TtsFallback | undefined][] = []
    const onVoice = (id: string, reason?: TtsFallback): number => heard.push([id, reason])
    fallback = 'quota'
    await new TextToSpeechService().speak('Xin chào.', { onVoice })
    voiceId = GEMINI
    fallback = undefined
    await new TextToSpeechService().speak('Xin chào.', { onVoice })
    assert.deepEqual(heard, [
      [PIPER, 'quota'],
      [GEMINI, undefined]
    ])
  })

  it('warns why Piper read an answer instead of Gemini, until Gemini reads one again', async () => {
    const { fallback: why } = text().settings.speech
    const tts = new TextToSpeechService()
    const warnings: (string | null)[] = []
    tts.subscribe(({ warning }) => {
      if (warnings.at(-1) !== warning) warnings.push(warning)
    })
    const answer = (words: string): Promise<void> =>
      tts.speakStream(createMockResponseStream(words, { chunkDelayMs: 1 }))

    fallback = 'quota'
    await tts.speak('Xin chào.')
    assert.equal(tts.getStatus().warning, why.quota)
    assert.equal(tts.getStatus().fallback, 'quota')
    fallback = 'refused'
    await answer('Câu một. Câu hai.')
    assert.equal(tts.getStatus().warning, why.refused)

    voiceId = GEMINI
    fallback = undefined
    await answer('Câu ba.')
    assert.equal(tts.getStatus().warning, null)
    assert.equal(tts.getStatus().fallback, null)
    assert.deepEqual(warnings, [null, why.quota, why.refused, null])
  })

  it('stops at once, and a stopped playback does not disturb the next one', async () => {
    for (const [voice, rate] of [
      [PIPER, 1],
      [GEMINI, 1.5]
    ] as const) {
      voiceId = voice
      const provider = new PiperTtsProvider()
      let finished = 0
      ends = false
      const first = provider.speak('Câu một.', { rate })
      await new Promise((done) => setTimeout(done, 5))
      provider.stop()
      await first
      ends = true
      await provider.speak('Câu hai.', { rate, onEnd: () => finished++ })
      assert.equal(finished, 1, voice)
      assert.equal(provider.isSpeaking(), false)
    }
  })
})

describe('sounds of the app', () => {
  const names = (): string[] => sounds.map(({ name }) => name)
  const soon = (): Promise<void> => new Promise((done) => setTimeout(done, 5))

  afterEach(soundsOver)

  it('come from the chosen speaker, as loud as chosen', async () => {
    saveDeviceSettings({ speakerId: 'usb', soundVolume: 0.3 })
    playSound('created')
    await soon()
    assert.deepEqual(
      sounds.map(({ name, volume, speaker }) => ({ name, volume, speaker })),
      [{ name: 'created', volume: 0.3, speaker: 'usb' }]
    )
  })

  it('are turned off by group, or all of them by the volume', async () => {
    saveDeviceSettings({ answerSounds: false })
    playSound('created')
    playSound('problem')
    saveDeviceSettings({ chimes: false })
    playSound('listening')
    await soon()
    assert.deepEqual(names(), [])
    playSound('sent')
    await soon()
    assert.deepEqual(names(), ['sent'])
    await soundsOver()
    saveDeviceSettings({ answerSounds: true, chimes: true, soundVolume: 0 })
    playSound('created')
    previewSound('created')
    await soon()
    assert.deepEqual(names(), ['sent'])
  })

  it('wait for each other, but a touch does not wait', async () => {
    playSound('sent')
    playSound('tap')
    playSound('created')
    playSound('on')
    await soon()
    assert.deepEqual(names(), ['sent', 'created'])
    assert.ok(sounds[1].at - sounds[0].at > 0.16, 'after the 160 ms of the first one')
    assert.ok(sounds[1].at - sounds[0].at < 0.25)
  })

  it('do not pile up', async () => {
    for (let i = 0; i < 20; i++) playSound('created')
    await soon()
    assert.ok(sounds.length <= 4, `${sounds.length} sounds`)
    const started = Date.now()
    await soundsOver()
    assert.ok(Date.now() - started < 2500)
  })

  it('can be listened to at once and one after another, even when they are off', async () => {
    saveDeviceSettings({ answerSounds: false })
    previewSound('created')
    await soon()
    previewSound('deleted')
    playSound('tap')
    await soon()
    assert.deepEqual(names(), ['created', 'deleted'])
    assert.ok(sounds[1].at - sounds[0].at < 0.1, 'it does not wait for the one before')
    assert.equal(cut, 1, 'which is stopped')
  })

  it('are over before the voice starts, and a voice stopped meanwhile stays silent', async () => {
    playSound('created')
    const asked = performance.now()
    await new PiperTtsProvider().speak('Đã tạo lịch.')
    assert.equal(played.length, 1)
    assert.ok(performance.now() - asked > 500, 'the sound takes 550 ms')

    playSound('reply')
    const provider = new PiperTtsProvider()
    const stopped = provider.speak('Không cần nữa.')
    await soon()
    provider.stop()
    await stopped
    assert.equal(played.length, 1)
  })

  it('do no harm without an audio output', async () => {
    playSound('reply')
    await soon()
    await soundsOver()
    closeOutput()
    globals.AudioContext = undefined
    playSound('reply')
    const started = Date.now()
    await soundsOver()
    assert.ok(Date.now() - started < 50, 'nothing to wait for')
    assert.deepEqual(names(), ['reply'])

    globals.AudioContext = FakeContext
    playSound('created')
    await soon()
    assert.deepEqual(names(), ['reply', 'created'], 'and sounds again once there is one')
  })
})
