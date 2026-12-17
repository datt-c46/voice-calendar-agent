/**
 * The small language models (SLM) to choose from, smallest download first: each has a few billion parameters, runs on a
 * laptop and answers in Vietnamese, English and Chinese. `id` is the name in the library of Ollama, `bytes` what it
 * downloads.
 */
export const LOCAL_MODELS = [
  { id: 'qwen3.5:2b', name: 'Qwen3.5 2B', bytes: 2_680_000_000 },
  { id: 'qwen3.5:4b', name: 'Qwen3.5 4B', bytes: 3_320_000_000 },
  { id: 'gemma3:4b', name: 'Gemma 3 4B', bytes: 3_350_000_000 },
  { id: 'qwen3.5:9b', name: 'Qwen3.5 9B', bytes: 6_550_000_000 }
] as const

export type LocalModelId = (typeof LOCAL_MODELS)[number]['id']

/** The best one for most computers. */
export const DEFAULT_LOCAL_MODEL: LocalModelId = 'qwen3.5:4b'

export const isLocalModel = (id: unknown): id is LocalModelId =>
  LOCAL_MODELS.some((model) => model.id === id)

export const localModelName = (id: LocalModelId): string =>
  LOCAL_MODELS.find((model) => model.id === id)?.name ?? id
