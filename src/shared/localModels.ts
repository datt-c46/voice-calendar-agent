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

/** The makers of graphics cards that the check of the computer tells apart. */
export const GPU_VENDORS = ['nvidia', 'amd', 'intel', 'apple', 'other'] as const
export type GpuVendor = (typeof GPU_VENDORS)[number]

/** What this computer has for the models (read by src/main/llm/hardware.ts); null: it could not be read. */
export interface LocalHardware {
  /** `process.platform` */
  platform: string
  /** `process.arch` */
  arch: string
  totalRamBytes: number | null
  cpuThreads: number | null
  /**
   * The graphics card that suits the models best; null: none was found, or none could be read (`gpuRead`). `unified`:
   * it uses the RAM (Apple's chips), and `memoryBytes` is then that RAM, or null.
   */
  gpu: {
    vendor: GpuVendor
    name: string | null
    memoryBytes: number | null
    unified: boolean
  } | null
  /** false: neither Chromium nor a driver could be asked, so `gpu: null` says nothing. Left out when they could. */
  gpuRead?: false
  /** Free on the disk where Ollama keeps its models (or where the nearest folder above it is). */
  freeDiskBytes: number | null
  /** The app would have to fetch Ollama itself first (about 3.6 GB at its peak). */
  mustDownloadOllama: boolean | null
}

/**
 * `good`: the graphics card holds all of it, so it answers in seconds; `slow`: it runs on the processor (or partly) and
 * takes a while; `too-weak`: not enough RAM; `no-room`: not enough free disk; `unknown`: what counts could not be read.
 */
export type LocalModelFit = 'good' | 'slow' | 'too-weak' | 'no-room' | 'unknown'

const GB = 1e9
const GIB = 2 ** 30
/**
 * RAM as the system counts it: a computer sold with 8 or 16 GB shows less, as the firmware keeps some, and graphics
 * built into the processor up to 2 GB more (16 GB laptops often show about 13.8).
 */
const RAM_8_GB = 7 * GIB
const RAM_16_GB = 13 * GIB

/**
 * What each model needs, kept apart from `LOCAL_MODELS`: the RAM to run on the processor, and the memory of a graphics
 * card that holds all of it. A card of its own that holds all of it needs only the RAM that any of them needs (8 GB).
 * Measured for the 9B, worked out for the others (December 2026).
 */
export const LOCAL_MODEL_NEEDS: Readonly<
  Record<LocalModelId, { ramBytes: number; gpuBytes: number }>
> = {
  'qwen3.5:2b': { ramBytes: RAM_8_GB, gpuBytes: 4.7 * GB },
  'qwen3.5:4b': { ramBytes: RAM_8_GB, gpuBytes: 5.5 * GB },
  'gemma3:4b': { ramBytes: RAM_8_GB, gpuBytes: 5.6 * GB },
  // It takes about 8.7 GB: a card with less than 10 GB keeps too little free beside what the screen uses.
  'qwen3.5:9b': { ramBytes: RAM_16_GB, gpuBytes: 10 * GB }
}

/** What Ollama keeps on the disk beside a model it downloads. */
const DISK_MARGIN_BYTES = 1 * GB
/** Ollama's archive and the folder it is unpacked into, both on the disk for a while. */
export const OLLAMA_PEAK_BYTES = 3.6 * GB
/** The part of the memory of an Apple chip that its graphics may use. */
const UNIFIED_SHARE = 2 / 3

/** The free disk that downloading a model takes: Ollama as well, when the app has to fetch it first. */
export function localModelDiskNeed(hw: LocalHardware, id: LocalModelId): number {
  const bytes = LOCAL_MODELS.find((model) => model.id === id)?.bytes ?? 0
  return bytes + DISK_MARGIN_BYTES + (hw.mustDownloadOllama === true ? OLLAMA_PEAK_BYTES : 0)
}

/** The memory of a graphics card that a model can use: 0 when it runs on the processor, null when nobody knows. */
function graphicsMemory(hw: LocalHardware): number | null {
  const { gpu } = hw
  // Not read is not none; but a Mac with Intel runs Ollama on the processor whatever its graphics are.
  if (gpu === null) return hw.gpuRead === false && hw.platform !== 'darwin' ? null : 0
  if (gpu.unified) {
    const shared = gpu.memoryBytes ?? hw.totalRamBytes
    return shared === null ? null : shared * UNIFIED_SHARE
  }
  // Ollama runs on the processor of a Mac with Intel.
  if (hw.platform === 'darwin') return 0
  if (gpu.memoryBytes !== null) return gpu.memoryBytes
  // Graphics built into the processor do not help much; a card of its own may, as far as anybody knows.
  return gpu.vendor === 'nvidia' || gpu.vendor === 'amd' ? null : 0
}

/** How well a model suits this computer. What could not be read never makes it too weak. */
export function localModelFit(hw: LocalHardware, id: LocalModelId): LocalModelFit {
  const need = LOCAL_MODEL_NEEDS[id]
  const ram = hw.totalRamBytes
  const graphics = graphicsMemory(hw)
  const onCard = graphics !== null && graphics >= need.gpuBytes
  // A card of its own may hold all of it as well when its memory could not be read. The memory of Apple's chips is the
  // RAM itself: what the model takes there, it takes from the RAM.
  const ownCard = hw.gpu?.unified !== true && (onCard || graphics === null)
  const ramNeed = ownCard ? RAM_8_GB : need.ramBytes
  if (ram !== null && ram < ramNeed) return 'too-weak'
  if (hw.freeDiskBytes !== null && hw.freeDiskBytes < localModelDiskNeed(hw, id)) return 'no-room'
  if (onCard) return 'good'
  return ram === null || graphics === null ? 'unknown' : 'slow'
}

/** The largest first; of two the same size, the one that suits most computers. */
const LARGEST_FIRST: readonly LocalModelId[] = [
  'qwen3.5:9b',
  'qwen3.5:4b',
  'gemma3:4b',
  'qwen3.5:2b'
]

function recommendedOf(
  hw: LocalHardware,
  fitOf: (id: LocalModelId) => LocalModelFit
): LocalModelId | null {
  const good = LARGEST_FIRST.find((id) => fitOf(id) === 'good')
  if (good) return good
  const ram = hw.totalRamBytes
  if (ram === null || ram < RAM_8_GB) return null
  // On the processor a smaller one answers sooner: the 4B from 16 GB of RAM, otherwise the 2B.
  const choices: LocalModelId[] = ram >= RAM_16_GB ? ['qwen3.5:4b', 'qwen3.5:2b'] : ['qwen3.5:2b']
  return choices.find((id) => fitOf(id) === 'slow' || fitOf(id) === 'unknown') ?? null
}

/** The model to take: the largest one the graphics card holds, otherwise one for the processor; null: none. */
export const recommendedLocalModel = (hw: LocalHardware): LocalModelId | null =>
  recommendedOf(hw, (id) => localModelFit(hw, id))

/** A model of the list as it is now (`LocalLlmStatusDTO`). */
export interface ListedModel {
  id: LocalModelId
  state: string
  /** The app downloads Ollama with it. */
  runtimeBytes?: number
}

/** The check of this session with what the list says now: the app fetches Ollama only while a model says so. */
export function hardwareNow(
  hw: LocalHardware,
  models: readonly ListedModel[] | null
): LocalHardware {
  if (!models) return hw
  return { ...hw, mustDownloadOllama: models.some((model) => model.runtimeBytes !== undefined) }
}

/** How well each model suits this computer now; one that is on the disk already needs no room for it. */
export function localModelFits(
  hw: LocalHardware | null,
  models: readonly ListedModel[] | null
): Record<LocalModelId, LocalModelFit> {
  const now = hw && hardwareNow(hw, models)
  const fitOf = ({ id }: { id: LocalModelId }): LocalModelFit => {
    if (!now) return 'unknown'
    const there = models?.some((model) => model.id === id && model.state === 'installed')
    return localModelFit(there ? { ...now, freeDiskBytes: null } : now, id)
  }
  return Object.fromEntries(LOCAL_MODELS.map((model) => [model.id, fitOf(model)])) as Record<
    LocalModelId,
    LocalModelFit
  >
}

/** What the guide to the models on this computer says. */
export interface LocalAdvice {
  fits: Record<LocalModelId, LocalModelFit>
  /** null: none suits, or too little is known. */
  recommended: LocalModelId | null
  /** Less RAM than even the smallest model needs: better use Cloud. */
  tooWeak: boolean
  /** The recommended one runs on the processor, at least partly: an answer takes 10 to 20 seconds. */
  slow: boolean
  /** No model is there, and not even the smallest one fits on the disk: the free space it needs. */
  roomNeeded: number | null
}

export function localAdvice(
  hw: LocalHardware | null,
  models: readonly ListedModel[] | null
): LocalAdvice {
  const fits = localModelFits(hw, models)
  if (!hw) return { fits, recommended: null, tooWeak: false, slow: false, roomNeeded: null }
  const now = hardwareNow(hw, models)
  const recommended = recommendedOf(now, (id) => fits[id])
  const smallest = LOCAL_MODELS[0].id
  const someThere = models?.some(({ state }) => state === 'installed') ?? false
  return {
    fits,
    recommended,
    tooWeak: fits[smallest] === 'too-weak',
    slow: recommended !== null && fits[recommended] === 'slow',
    roomNeeded:
      !someThere && fits[smallest] === 'no-room' ? localModelDiskNeed(now, smallest) : null
  }
}
