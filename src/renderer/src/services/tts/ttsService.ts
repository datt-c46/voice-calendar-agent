import { ITextToSpeechProvider } from './ITextToSpeechProvider'
import { WebSpeechTtsProvider } from './webSpeechProvider'
import { PiperTtsProvider } from './piperProvider'
import { MockTtsProvider } from './mockTtsProvider'
import { formatAgentResponse } from './responseFormatter'
import { selectVoice } from './speechFormatter'
import { text as texts } from '../../../../shared/i18n'
import { deviceSettings } from '../../utils/deviceSettings'
import { TTSQueue } from './ttsQueue'
import { SpeakOptions, SpeakStreamOptions, TTSStatus, TTSVoice } from './types'
import { IResponseStream } from '../streaming/types'
import type { TtsFallback } from '../../../../shared/backend'

export type TTSStatusListener = (status: TTSStatus) => void

/** The preload bridge exposes server-side (voice-backend Piper) synthesis. */
function hasPiperApi(): boolean {
  return (
    typeof window !== 'undefined' &&
    'api' in window &&
    typeof window.api?.piperSynthesize === 'function'
  )
}

/** Speed, volume and speaker from the settings of this machine. */
function chosenSound(): Pick<SpeakOptions, 'rate' | 'volume' | 'speakerId'> {
  const { speechRate, speechVolume, speakerId } = deviceSettings()
  return { rate: speechRate, volume: speechVolume, speakerId }
}

/**
 * High-level Text-To-Speech Service (Milestone 3.2 + Piper Integration).
 *
 * Coordinates provider lifecycle (Piper Neural TTS, Web Speech API, Mock),
 * voice selection for the chosen language, response formatting, sequential TTS queue management,
 * and state notifications.
 */
export class TextToSpeechService {
  private provider: ITextToSpeechProvider
  private queue: TTSQueue
  private selectedVoice: TTSVoice | null = null
  private speaksLanguage = false
  private warning: string | null = null
  /** Why the last text was read by Piper instead of the chosen Gemini voice; `warning` says it. */
  private fallback: TtsFallback | null = null
  private error: string | null = null
  private latencyMs: number | null = null
  private listeners: Set<TTSStatusListener> = new Set()
  private initialized = false

  constructor(customProvider?: ITextToSpeechProvider) {
    if (customProvider) {
      this.provider = customProvider
    } else if (hasPiperApi()) {
      // Prioritize local neural Piper TTS when available
      this.provider = new PiperTtsProvider()
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.provider = new WebSpeechTtsProvider()
    } else {
      this.provider = new MockTtsProvider()
    }

    this.queue = new TTSQueue(this.provider)

    // Forward queue status changes to service listeners
    this.queue.subscribe((queueStatus) => {
      this.error = queueStatus.error
      if (
        queueStatus.metrics.firstSentenceStartedAt &&
        queueStatus.metrics.queueCreatedAt &&
        this.latencyMs === null
      ) {
        this.latencyMs =
          queueStatus.metrics.firstSentenceStartedAt - queueStatus.metrics.queueCreatedAt
      }
      this.notifyListeners()
    })
  }

  public async initialize(): Promise<void> {
    if (this.initialized) {
      return
    }

    try {
      if (hasPiperApi() && this.provider.id !== 'piper-tts') {
        this.provider = new PiperTtsProvider()
        this.queue.setProvider(this.provider)
      }

      const isAvail = await this.provider.isAvailable()
      if (!isAvail) {
        // Fallback chain: Piper -> Web Speech -> Mock
        if (
          this.provider.id === 'piper-tts' &&
          typeof window !== 'undefined' &&
          'speechSynthesis' in window
        ) {
          console.warn('[TTS] Piper TTS unavailable, falling back to Web Speech API.')
          this.provider = new WebSpeechTtsProvider()
          this.queue.setProvider(this.provider)
        } else {
          console.warn(
            `[TTS] Provider ${this.provider.name} unavailable. Switching to Mock provider.`
          )
          this.provider = new MockTtsProvider()
          this.queue.setProvider(this.provider)
        }
      }

      await this.refreshVoices()
      this.initialized = true
    } catch (err) {
      console.error('[TTS] Error initializing TTS service:', err)
      this.error = (err as Error).message
      this.notifyListeners()
    }
  }

  public getProvider(): ITextToSpeechProvider {
    return this.provider
  }

  /**
   * Re-runs provider selection, e.g. after signing in to voice-backend: server voices are unavailable while signed
   * out, so initialize() may have fallen back to Web Speech.
   */
  public async reinitialize(): Promise<void> {
    this.stop()
    if (hasPiperApi() && this.provider.id !== 'piper-tts') {
      this.provider = new PiperTtsProvider()
      this.queue.setProvider(this.provider)
    }
    this.initialized = false
    await this.initialize()
  }

  public async setProviderById(providerId: 'piper-tts' | 'web-speech' | 'mock-tts'): Promise<void> {
    let newProvider: ITextToSpeechProvider
    if (providerId === 'piper-tts') {
      newProvider = new PiperTtsProvider()
    } else if (providerId === 'web-speech') {
      newProvider = new WebSpeechTtsProvider()
    } else {
      newProvider = new MockTtsProvider()
    }

    this.setProvider(newProvider)
    await this.initialize()
  }

  /** Picks the voice of the chosen language; call it again when the language changes. */
  public async refreshVoices(): Promise<void> {
    const voices = await this.provider.getVoices()
    const selection = selectVoice(voices, texts().voiceLocale)

    this.selectedVoice = selection.voice
    // The server picks a voice that speaks the language of each text by itself.
    const server = this.provider.id === 'piper-tts'
    this.speaksLanguage = server || selection.speaksLanguage
    this.warning = server ? null : selection.warning
    this.fallback = null

    console.log(
      `[TTS] Selected voice: ${this.selectedVoice?.name || 'none'} (${this.selectedVoice?.lang || 'none'}). speaks the language: ${this.speaksLanguage}`
    )
    if (this.warning) {
      console.warn(`[TTS] Warning: ${this.warning}`)
    }

    this.notifyListeners()
  }

  /**
   * Vocalize an Assistant response string.
   * Formats the response, splits it into sentences, and queues them sequentially.
   */
  public async speak(text: string, options?: SpeakOptions): Promise<void> {
    const formatted = formatAgentResponse(text)
    if (!formatted.ttsText) {
      return
    }

    if (!this.initialized) {
      await this.initialize()
    }

    this.error = null
    this.latencyMs = null

    const resolvedOptions: SpeakOptions = {
      ...chosenSound(),
      ...options,
      voice: options?.voice || this.selectedVoice,
      lang: options?.lang || texts().voiceLocale,
      onVoice: this.voiceHeard(options?.onVoice)
    }

    try {
      await this.queue.speak(formatted.ttsText, resolvedOptions)
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err)
      console.error('[TTS] speak() failed:', errMsg)
      this.error = errMsg
      this.notifyListeners()
    }
  }

  /**
   * Vocalize an incremental response stream (Milestone 4.2).
   * Chunks are received from the stream, segmented by SentenceBuffer,
   * and immediately enqueued into the playback queue sentence-by-sentence.
   */
  public async speakStream(stream: IResponseStream, options?: SpeakStreamOptions): Promise<void> {
    if (!this.initialized) {
      await this.initialize()
    }

    this.error = null
    this.latencyMs = null

    const resolvedOptions: SpeakStreamOptions = {
      ...chosenSound(),
      ...options,
      voice: options?.voice || this.selectedVoice,
      lang: options?.lang || texts().voiceLocale,
      onVoice: this.voiceHeard(options?.onVoice)
    }

    try {
      await this.queue.speakStream(stream, resolvedOptions)
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err)
      console.error('[TTS] speakStream() failed:', errMsg)
      this.error = errMsg
      this.notifyListeners()
    }
  }

  /**
   * Hears of each voice that spoke. When Piper stood in for the chosen Gemini voice the warning says why, until the
   * chosen voice speaks again.
   */
  private voiceHeard(onVoice?: SpeakOptions['onVoice']): NonNullable<SpeakOptions['onVoice']> {
    return (voiceId, fallback) => {
      const reason = fallback ?? null
      if (reason !== this.fallback) {
        this.fallback = reason
        this.warning = reason ? texts().settings.speech.fallback[reason] : null
        this.notifyListeners()
      }
      onVoice?.(voiceId, fallback)
    }
  }

  /** Forgets why Piper stood in for Gemini: it was about another account, or another voice. */
  public clearFallback(): void {
    if (this.fallback === null) return
    this.fallback = null
    this.warning = null
    this.notifyListeners()
  }

  /**
   * Stop any active speech and clear remaining queue immediately.
   */
  public stop(): void {
    try {
      this.queue.stop()
    } catch (err) {
      console.warn('[TTS] Error during stop():', err)
    }
    this.notifyListeners()
  }

  public isSpeaking(): boolean {
    return this.queue.isSpeaking()
  }

  public getQueue(): TTSQueue {
    return this.queue
  }

  public getStatus(): TTSStatus {
    const queueStatus = this.queue.getStatus()

    return {
      state: queueStatus.state,
      isSpeaking: queueStatus.isSpeaking,
      providerId: this.provider.id,
      providerName: this.provider.name,
      selectedVoice: this.selectedVoice,
      speaksLanguage: this.speaksLanguage,
      warning: this.warning,
      fallback: this.fallback,
      error: this.error || queueStatus.error,
      latencyMs: this.latencyMs,
      progress: queueStatus.progress,
      metrics: queueStatus.metrics
    }
  }

  public subscribe(listener: TTSStatusListener): () => void {
    this.listeners.add(listener)
    listener(this.getStatus())
    return () => {
      this.listeners.delete(listener)
    }
  }

  public setProvider(provider: ITextToSpeechProvider): void {
    this.stop()
    this.provider = provider
    this.queue.setProvider(provider)
    this.initialized = false
    void this.initialize()
  }

  private notifyListeners(): void {
    const status = this.getStatus()
    this.listeners.forEach((listener) => {
      try {
        listener(status)
      } catch (err) {
        console.error('[TTS] Listener error:', err)
      }
    })
  }
}

// Global singleton instance for the renderer process
export const defaultTtsService = new TextToSpeechService()
