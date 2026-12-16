/** The parts of sherpa-onnx-node (untyped) that this folder uses. */
declare module 'sherpa-onnx-node' {
  interface AudioStream {
    acceptWaveform(audio: { samples: Float32Array; sampleRate: number }): void
  }
  export interface OfflineResult {
    text: string
    tokens: string[]
    timestamps: number[]
    ys_log_probs: number[]
  }
  export class OfflineRecognizer {
    static createAsync(config: unknown): Promise<OfflineRecognizer>
    /** Phrases to favour, separated by `/`. */
    createStream(hotwords?: string): AudioStream
    decodeAsync(stream: AudioStream): Promise<OfflineResult>
  }
  export interface KeywordResult {
    /** Empty while nothing was spotted. */
    keyword: string
    /** Seconds from the start of the stream, one per token of the keyword. */
    timestamps: number[]
  }
  export class KeywordSpotter {
    constructor(config: unknown)
    createStream(): AudioStream & { inputFinished(): void }
    isReady(stream: AudioStream): boolean
    decode(stream: AudioStream): void
    getResult(stream: AudioStream): KeywordResult
  }
  const sherpa: {
    OfflineRecognizer: typeof OfflineRecognizer
    KeywordSpotter: typeof KeywordSpotter
  }
  export default sherpa
}
