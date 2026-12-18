import type {
  CalendarAgentAPI,
  PiperSynthesizeRequest,
  PiperSynthesizeResult
} from '../../../../shared/ipc'
import { getLang, text as texts } from '../../../../shared/i18n'
import { ITextToSpeechProvider } from './ITextToSpeechProvider'
import { SpeakOptions, TTSVoice } from './types'
import { soundsOver } from '../../sounds/player'
import { routeToSpeaker } from '../../utils/audioOutput'
import { isGeminiVoice } from '../../utils/voices'

/** voice-backend rejects texts over TTS_MAX_CHARS (default 1000). */
export const MAX_TTS_CHARS = 900

/** Voice shown when the server list is unavailable; never sent to the server (it picks the user's voice). */
const serverDefaultVoice = (): TTSVoice => ({
  id: 'server-default',
  name: texts().voice.serverVoice,
  lang: texts().voiceLocale,
  isDefault: true,
  localService: false
})

// Safe access to window.api in both renderer and node/test environments.
function getWindowApi(): CalendarAgentAPI | undefined {
  if (typeof window !== 'undefined' && 'api' in window) return window.api
  return undefined
}

const volumeOf = (options?: SpeakOptions): number => Math.max(0, Math.min(1, options?.volume ?? 1))

const synthesisRequest = (text: string, options?: SpeakOptions): PiperSynthesizeRequest => ({
  text,
  language: getLang(),
  ...(options?.rate !== undefined && options.rate !== 1 ? { rate: options.rate } : {})
})

/** Splits text into pieces of at most `max` chars, preferring sentence, then word boundaries. */
export function chunkTextForTts(text: string, max = MAX_TTS_CHARS): string[] {
  const chunks: string[] = []
  let rest = text.trim()
  while (rest.length > max) {
    const head = rest.slice(0, max + 1)
    let cut = Math.max(...['. ', '! ', '? ', '。', '！', '？'].map((end) => head.lastIndexOf(end)))
    if (cut > 0) cut += 1
    else cut = Math.max(...[', ', '; ', '，', '；'].map((end) => head.lastIndexOf(end)))
    if (cut <= 0) cut = head.lastIndexOf(' ')
    if (cut <= 0) cut = max
    chunks.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) chunks.push(rest)
  return chunks
}

/**
 * Piper neural TTS running on voice-backend (renderer → IPC → main → POST /tts/synthesize).
 * The voice is chosen by the server from the user's settings (`PATCH /me/settings ttsVoiceId`).
 */
export class PiperTtsProvider implements ITextToSpeechProvider {
  public readonly id = 'piper-tts'
  public readonly name = 'Piper Neural TTS (voice-backend)'

  private speaking = false
  /** Bumped by stop(): a synthesis that finishes after stop() must not start playing. */
  private generation = 0
  private currentAudio: HTMLAudioElement | null = null
  private currentBlobUrl: string | null = null
  private cachedVoices: TTSVoice[] | null = null
  private audioContext: AudioContext | null = null
  private currentSource: AudioBufferSourceNode | null = null
  private pendingResolve: (() => void) | null = null
  /** The voice of the text said next, asked for while the one before it is heard. */
  private prepared: { key: string; result: Promise<PiperSynthesizeResult> } | null = null
  /** The voice that spoke last. */
  private lastVoiceId = ''

  public async isAvailable(): Promise<boolean> {
    if (typeof window === 'undefined') return true
    const api = getWindowApi()
    if (!api?.getPiperStatus) return true
    try {
      // false while signed out or when the server has TTS disabled
      return (await api.getPiperStatus()).isAvailable
    } catch {
      return false
    }
  }

  public async getVoices(): Promise<TTSVoice[]> {
    if (this.cachedVoices && this.cachedVoices.length > 0) return this.cachedVoices

    const api = getWindowApi()
    if (!api?.getPiperVoices) return [serverDefaultVoice()]

    try {
      const voices = await api.getPiperVoices()
      if (voices.length > 0) {
        this.cachedVoices = voices.map((v) => ({
          id: v.id,
          name: v.name,
          lang: v.lang,
          isDefault: v.isDefault,
          localService: false
        }))
        return this.cachedVoices
      }
    } catch (err) {
      console.warn('[PiperTtsProvider] Failed to fetch server voices:', err)
    }
    return [serverDefaultVoice()]
  }

  public async speak(text: string, options?: SpeakOptions): Promise<void> {
    const trimmed = text.trim()
    if (!trimmed) return

    // Stop previous playback if any
    this.halt()
    const generation = this.generation

    const api = getWindowApi()
    if (!api?.piperSynthesize) {
      // Offline / unit test simulation fallback
      return this.simulateFallbackSpeak(trimmed, options)
    }

    try {
      for (const chunk of chunkTextForTts(trimmed)) {
        const result = await this.synthesize(api, synthesisRequest(chunk, options))
        await soundsOver()
        if (generation !== this.generation) return // stopped while synthesizing
        if (!result?.audioBase64) throw new Error('Piper TTS returned empty audio payload.')
        options?.onVoice?.(result.voiceId, result.fallback)
        this.lastVoiceId = result.voiceId ?? ''
        await this.play(result, options)
        if (generation !== this.generation) return
      }
    } catch (err: unknown) {
      const errorObj = err instanceof Error ? err : new Error(String(err))
      console.error('[PiperTtsProvider] Synthesis/playback error:', errorObj)
      this.speaking = false
      options?.onError?.(errorObj)
      throw errorObj
    }
  }

  /**
   * A voice from the internet takes seconds to make, so the next text is asked for while this one is heard. Not one of
   * the server's own voices: they are made fast enough, and the server allows each user 30 requests a minute.
   */
  public prepare(text: string, options?: SpeakOptions): void {
    const api = getWindowApi()
    const [first] = chunkTextForTts(text)
    if (!isGeminiVoice(this.lastVoiceId) || !api?.piperSynthesize || !first) return
    const request = synthesisRequest(first, options)
    const result = api.piperSynthesize(request)
    result.catch(() => undefined) // it is asked for again when it is spoken
    this.prepared = { key: JSON.stringify(request), result }
  }

  /** The prepared voice, when it is the one asked for and did not fail. */
  private synthesize(
    api: CalendarAgentAPI,
    request: PiperSynthesizeRequest
  ): Promise<PiperSynthesizeResult> {
    const prepared = this.prepared
    if (prepared?.key !== JSON.stringify(request)) return api.piperSynthesize(request)
    this.prepared = null
    return prepared.result.catch(() => api.piperSynthesize(request))
  }

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return null
    if (!this.audioContext || this.audioContext.state === 'closed') {
      this.audioContext = new AudioCtx()
    }
    if (this.audioContext.state === 'suspended') {
      void this.audioContext.resume()
    }
    return this.audioContext
  }

  private play(result: PiperSynthesizeResult, options?: SpeakOptions): Promise<void> {
    const binary = atob(result.audioBase64.replace(/\s+/g, ''))
    const audioData = new ArrayBuffer(binary.length)
    const bytes = new Uint8Array(audioData)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)

    // The server applies the speaking rate, but not to Gemini's voices: an audio element speeds those up without
    // raising their pitch. Everything else plays through Web Audio.
    const speed = isGeminiVoice(result.voiceId ?? '') ? (options?.rate ?? 1) : 1
    const ctx = speed === 1 ? this.getAudioContext() : null
    return new Promise<void>((resolve) => {
      this.pendingResolve = resolve
      if (ctx) void this.playInContext(ctx, audioData, result.mimeType, options, resolve)
      else void this.playInElement(audioData, result.mimeType, speed, options, resolve)
    })
  }

  private async playInContext(
    ctx: AudioContext,
    audioData: ArrayBuffer,
    mimeType: string,
    options: SpeakOptions | undefined,
    resolve: () => void
  ): Promise<void> {
    try {
      await routeToSpeaker(ctx, options?.speakerId ?? '')
      const audioBuffer = await ctx.decodeAudioData(audioData.slice(0))
      if (this.pendingResolve !== resolve) return // stopped meanwhile
      const source = ctx.createBufferSource()
      source.buffer = audioBuffer
      const gainNode = ctx.createGain()
      gainNode.gain.value = volumeOf(options)
      source.connect(gainNode)
      gainNode.connect(ctx.destination)

      this.currentSource = source
      this.speaking = true
      options?.onStart?.()

      source.onended = () => {
        if (this.currentSource === source) {
          this.currentSource = null
          this.speaking = false
        }
        this.settle(resolve)
        options?.onEnd?.()
      }
      source.start(0)
    } catch (err) {
      if (this.pendingResolve !== resolve) return
      console.warn('[PiperTtsProvider] Web Audio failed, using an audio element:', err)
      await this.playInElement(audioData, mimeType, 1, options, resolve)
    }
  }

  private async playInElement(
    audioData: ArrayBuffer,
    mimeType: string,
    speed: number,
    options: SpeakOptions | undefined,
    resolve: () => void
  ): Promise<void> {
    let audio: HTMLAudioElement | null = null
    const finish = (): void => {
      if (this.currentAudio !== audio) return // stopped: stop() has cleaned up already
      this.cleanupCurrentAudio()
      options?.onEnd?.()
      this.settle(resolve)
    }
    /** Too slow is better than silent: what cannot be played faster is played by Web Audio, at its own speed. */
    const fail = (reason: unknown): void => {
      if (this.currentAudio !== audio) return
      console.warn('[PiperTtsProvider] Playback failed:', reason)
      // At speed 1, Web Audio has been tried before.
      const heard = (audio?.currentTime ?? 0) > 0
      const ctx = heard || speed === 1 ? null : this.getAudioContext()
      if (!ctx) return finish()
      this.cleanupCurrentAudio()
      void this.playInContext(ctx, audioData, mimeType, options, resolve)
    }
    try {
      const blobUrl = URL.createObjectURL(new Blob([audioData], { type: mimeType || 'audio/wav' }))
      this.currentBlobUrl = blobUrl
      audio = new Audio(blobUrl)
      this.currentAudio = audio
      audio.volume = volumeOf(options)
      audio.defaultPlaybackRate = speed // loading the audio resets `playbackRate` to this one
      audio.playbackRate = speed
      audio.preservesPitch = true
      audio.onplay = () => {
        this.speaking = true
        options?.onStart?.()
      }
      audio.onended = finish
      audio.onerror = () => fail(audio?.error?.message)
      await routeToSpeaker(audio, options?.speakerId ?? '')
      if (this.currentAudio === audio) await audio.play()
    } catch (err) {
      fail(err)
    }
  }

  /** Resolves a playback promise once (stop() also resolves it so the queue never hangs). */
  private settle(resolve: () => void): void {
    if (this.pendingResolve === resolve) this.pendingResolve = null
    resolve()
  }

  private simulateFallbackSpeak(text: string, options?: SpeakOptions): Promise<void> {
    this.speaking = true
    options?.onStart?.()

    const durationMs = Math.min(100, Math.max(10, text.length * 2))

    return new Promise<void>((resolve) => {
      setTimeout(() => {
        this.speaking = false
        options?.onEnd?.()
        resolve()
      }, durationMs)
    })
  }

  public stop(): void {
    this.prepared = null
    this.halt()
  }

  /** Ends what is heard now; what was prepared stays. */
  private halt(): void {
    this.generation++
    if (this.currentSource) {
      try {
        this.currentSource.stop()
      } catch {
        // already stopped
      }
      this.currentSource = null
    }
    if (this.currentAudio) {
      try {
        this.currentAudio.pause()
        this.currentAudio.currentTime = 0
      } catch (err) {
        console.warn('[PiperTtsProvider] Error pausing audio:', err)
      }
    }
    this.cleanupCurrentAudio()
    const pending = this.pendingResolve
    if (pending) this.settle(pending)
  }

  public isSpeaking(): boolean {
    return this.speaking
  }

  private cleanupCurrentAudio(): void {
    this.speaking = false
    if (this.currentBlobUrl) {
      try {
        URL.revokeObjectURL(this.currentBlobUrl)
      } catch {
        // Ignore blob revoke error
      }
      this.currentBlobUrl = null
    }
    this.currentAudio = null
  }
}
