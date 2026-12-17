import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { KeywordSpotter } from 'sherpa-onnx-node'
import { SPEECH_SAMPLE_RATE, type WakeSpotter } from './localSpeech'

/** Downloaded by `pnpm stt:model`. */
export const KEYWORD_MODEL_FILES = {
  encoder: 'encoder-epoch-13-avg-2-chunk-16-left-64.int8.onnx',
  decoder: 'decoder-epoch-13-avg-2-chunk-16-left-64.onnx',
  joiner: 'joiner-epoch-13-avg-2-chunk-16-left-64.int8.onnx',
  tokens: 'tokens.txt',
  pronunciations: 'en.phone'
} as const

/** How much the phrase is favoured, and how sure the model must be (both measured, see resources/kws-en-zh). */
const KEYWORD_SCORE = 2
const KEYWORD_THRESHOLD = 0.2
/** Silence added after the audio, so the last sounds of a phrase at its very end are decoded too. */
const TAIL = new Float32Array(0.65 * SPEECH_SAMPLE_RATE)

/** Small English + Chinese model that only answers "was this phrase said, and when". */
export class SherpaKeywordSpotter implements WakeSpotter {
  private spotter: { tokens: string; engine: KeywordSpotter } | null = null

  constructor(readonly modelDir: string) {}

  isAvailable(): boolean {
    return Object.values(KEYWORD_MODEL_FILES).every((file) => existsSync(join(this.modelDir, file)))
  }

  async load(tokens: string): Promise<void> {
    await this.engine(tokens)
  }

  unload(): void {
    this.spotter = null
  }

  async endOfPhrase(samples: Float32Array, tokens: string): Promise<number | null> {
    const engine = await this.engine(tokens)
    const stream = engine.createStream()
    stream.acceptWaveform({ samples, sampleRate: SPEECH_SAMPLE_RATE })
    stream.acceptWaveform({ samples: TAIL, sampleRate: SPEECH_SAMPLE_RATE })
    stream.inputFinished()
    while (engine.isReady(stream)) {
      engine.decode(stream)
      const { keyword, timestamps } = engine.getResult(stream)
      if (keyword) return timestamps.at(-1) ?? 0
    }
    return null
  }

  private async engine(tokens: string): Promise<KeywordSpotter> {
    if (this.spotter?.tokens === tokens) return this.spotter.engine
    const path = (file: keyof typeof KEYWORD_MODEL_FILES): string =>
      join(this.modelDir, KEYWORD_MODEL_FILES[file])
    const { default: sherpa } = await import('sherpa-onnx-node')
    const keywords = tokens
      .split('\n')
      .map((line) => `${line} @wake\n`)
      .join('')
    const engine = new sherpa.KeywordSpotter({
      featConfig: { sampleRate: SPEECH_SAMPLE_RATE, featureDim: 80 },
      modelConfig: {
        transducer: { encoder: path('encoder'), decoder: path('decoder'), joiner: path('joiner') },
        tokens: path('tokens'),
        numThreads: 1,
        provider: 'cpu',
        debug: 0
      },
      maxActivePaths: 4,
      numTrailingBlanks: 1,
      keywordsScore: KEYWORD_SCORE,
      keywordsThreshold: KEYWORD_THRESHOLD,
      keywordsBuf: keywords,
      keywordsBufSize: Buffer.byteLength(keywords)
    })
    this.spotter = { tokens, engine }
    return engine
  }
}
