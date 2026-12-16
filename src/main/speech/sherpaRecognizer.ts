import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { OfflineRecognizer } from 'sherpa-onnx-node'
import { SPEECH_SAMPLE_RATE, type LocalRecognizer, type RecognizedTokens } from './localSpeech'

/** Downloaded by `pnpm stt:model` (bpe.vocab is in the repository). */
export const MODEL_FILES = {
  encoder: 'encoder.int8.onnx',
  decoder: 'decoder.onnx',
  joiner: 'joiner.int8.onnx',
  tokens: 'tokens.txt',
  vocabulary: 'bpe.vocab'
} as const

/** How much the wake phrase is favoured over similar sounds. */
const WAKE_BOOST = 1.5

/** Gipformer 1.5, a Zipformer transducer for Vietnamese, run in this process by sherpa-onnx (on its own threads). */
export class SherpaRecognizer implements LocalRecognizer {
  private loading: Promise<OfflineRecognizer> | null = null

  constructor(private readonly modelDir: string) {}

  isAvailable(): boolean {
    return Object.values(MODEL_FILES).every((file) => existsSync(join(this.modelDir, file)))
  }

  async load(): Promise<void> {
    await this.recognizer()
  }

  unload(): void {
    this.loading = null
  }

  async recognize(samples: Float32Array, favoured: string): Promise<RecognizedTokens> {
    const recognizer = await this.recognizer()
    const stream = recognizer.createStream(favoured.toUpperCase())
    stream.acceptWaveform({ samples, sampleRate: SPEECH_SAMPLE_RATE })
    const result = await recognizer.decodeAsync(stream)
    return { tokens: result.tokens, timestamps: result.timestamps, logProbs: result.ys_log_probs }
  }

  private recognizer(): Promise<OfflineRecognizer> {
    this.loading ??= this.create().catch((error: unknown) => {
      this.loading = null // try again next time
      throw error
    })
    return this.loading
  }

  private async create(): Promise<OfflineRecognizer> {
    const path = (file: keyof typeof MODEL_FILES): string => join(this.modelDir, MODEL_FILES[file])
    const { default: sherpa } = await import('sherpa-onnx-node')
    return sherpa.OfflineRecognizer.createAsync({
      featConfig: { sampleRate: SPEECH_SAMPLE_RATE, featureDim: 80 },
      modelConfig: {
        transducer: { encoder: path('encoder'), decoder: path('decoder'), joiner: path('joiner') },
        tokens: path('tokens'),
        modelingUnit: 'bpe',
        bpeVocab: path('vocabulary'),
        numThreads: 1,
        provider: 'cpu',
        debug: 0
      },
      decodingMethod: 'modified_beam_search',
      maxActivePaths: 4,
      hotwordsScore: WAKE_BOOST
    })
  }
}
