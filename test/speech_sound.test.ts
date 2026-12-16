/** Speed, volume and speaker of the answers read aloud, against stand-ins for the browser's audio. */
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import type { PiperSynthesizeRequest } from '../src/shared/ipc'
import { PiperTtsProvider } from '../src/renderer/src/services/tts/piperProvider'
import { TextToSpeechService } from '../src/renderer/src/services/tts/ttsService'
import { playChime } from '../src/renderer/src/utils/chime'
import { saveDeviceSettings } from '../src/renderer/src/utils/deviceSettings'

const globals = globalThis as Record<string, unknown>
const SAVED = ['window', 'AudioContext', 'Audio', 'URL'].map((key) => [key, globals[key]] as const)
const PIPER = 'vi_VN-vais'
const GEMINI = 'gemini-Kore'

let played: string[]
let asked: PiperSynthesizeRequest[]
let voiceId: string
let unplugged: Set<string>
/** Playback ends by itself; false: it goes on until it is stopped. */
let ends: boolean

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
  currentTime = 0
  destination = {}
  async decodeAudioData(): Promise<object> {
    return {}
  }
  close = (): Promise<void> => Promise.resolve()
  createGain(): object {
    const gain = {
      value: 1,
      setValueAtTime: () => undefined,
      exponentialRampToValueAtTime: () => undefined
    }
    const node = { gain, connect: (next: object) => next }
    this.lastGain = gain
    return node
  }
  lastGain = { value: 1 }
  createBufferSource(): object {
    const source = {
      buffer: null,
      onended: null as (() => void) | null,
      connect: () => undefined,
      start: () => {
        played.push(`web audio, volume ${this.lastGain.value}, speaker "${this.sinkId}"`)
        if (ends) setImmediate(() => source.onended?.())
      },
      stop: () => setImmediate(() => source.onended?.())
    }
    return source
  }
  createOscillator(): object {
    const node = {
      frequency: { value: 0 },
      connect: (next: object) => next,
      start: () => {},
      stop: () => {}
    }
    played.push(`note, speaker "${this.sinkId}"`)
    return node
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
  private interrupt: ((error: Error) => void) | null = null
  async play(): Promise<void> {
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
  asked = []
  voiceId = PIPER
  unplugged = new Set()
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
        return { audioBase64: 'UklGRg==', mimeType: 'audio/wav', voiceId }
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

describe('chime', () => {
  it('plays two notes on the chosen speaker, unless it was turned off', async () => {
    saveDeviceSettings({ speakerId: 'usb' })
    await playChime('wake')
    assert.deepEqual(played, ['note, speaker "usb"', 'note, speaker "usb"'])
    played = []
    saveDeviceSettings({ chimes: false })
    await playChime('sleep')
    assert.deepEqual(played, [])
  })
})
