/**
 * What this computer has for the language models on it (SLM): RAM, processor threads, the graphics card and its
 * memory, the free disk where Ollama keeps the models, and whether the app would have to fetch Ollama first. It is
 * read once per session, when somebody first asks, without holding anything up; whatever cannot be read is null, and
 * the check never throws.
 */
import { execFile } from 'node:child_process'
import { readdir, readFile, statfs } from 'node:fs/promises'
import { availableParallelism, totalmem } from 'node:os'
import { dirname, isAbsolute, join, posix } from 'node:path'
import { GPU_VENDORS, type GpuVendor, type LocalHardware } from '../../shared/localModels'

export interface HardwareProbe {
  /** The same answer all session long. Never throws. */
  check(): Promise<LocalHardware>
}

export interface HardwareProbeDeps {
  /** Where the app's own Ollama keeps the models; the folder may not be there yet. */
  modelsDir: string
  /** Where an Ollama of the computer may keep them (`ollamaModelDirs`): measured when the app's folder is not there. */
  otherModelsDirs?: readonly string[]
  /** This answer instead of a check, for tests that must not depend on the computer they run on. */
  fixed?: LocalHardware | null
  platform?: string
  arch?: string
  totalMemory?: () => number
  cpuThreads?: () => number
  /** Electron's `app.getGPUInfo('basic')`, which is untyped. */
  gpuInfo?: () => Promise<unknown>
  /** Runs a program and gives what it printed; throws when it is missing, fails, or takes longer than `timeoutMs`. */
  run?: (file: string, args: readonly string[], timeoutMs: number) => Promise<string>
  readText?: (path: string) => Promise<string>
  listDir?: (path: string) => Promise<string[]>
  statfs?: (path: string) => Promise<{ bavail: number; bsize: number }>
  /** Whether the app would download Ollama before the first model; null: it cannot tell. */
  mustDownloadOllama?: () => Promise<boolean | null>
  /** How long one part of the check may take. */
  timeoutMs?: number
  log?: (message: string, error?: unknown) => void
}

interface Card {
  vendor: GpuVendor
  name: string | null
  memoryBytes: number | null
}

const TIMEOUT_MS = 5_000
/** More than any computer has: a larger number is a misreading. */
const MAX_BYTES = 2 ** 52
const MAX_GPU_BYTES = 2 ** 42
/** No computer has more cards than this; a longer list is a misreading. */
const MAX_CARDS = 16
/** PCI vendor ids. */
const VENDOR_IDS = new Map<number, GpuVendor>([
  [0x10de, 'nvidia'],
  [0x1002, 'amd'],
  [0x1022, 'amd'],
  [0x8086, 'intel'],
  [0x106b, 'apple']
])
/** Drawing without a graphics card: in software, or on the adapter of a virtual machine. */
const NO_CARD = new Set([0, 0xffff, 0x1ae0, 0x1414, 0x15ad, 0x80ee, 0x1af4, 0x1234, 0x1b36])
/** Which card suits the models best when the memory of none could be read. */
const VENDOR_ORDER: readonly GpuVendor[] = ['nvidia', 'amd', 'apple', 'intel', 'other']
/** The graphics cards of Linux: `card0`, `card1`… (the outputs of a card are named `card1-DP-1`). */
const DRM = '/sys/class/drm'
const NVIDIA_QUERY = ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits']

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

/** A number in `[min, max]`, or null. */
const amount = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null

const threads = (value: unknown): number | null =>
  Number.isInteger(value) ? amount(value, 1, 65_536) : null

/** A name to show: printable and not too long. */
function cardName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return name.length > 0 && name.length <= 100 ? name : null
}

/** `process.platform` and `process.arch` are short words. */
const systemWord = (value: unknown): string | null =>
  typeof value === 'string' && /^[a-z0-9_]{1,20}$/.test(value) ? value : null

function checkedGpu(value: unknown): LocalHardware['gpu'] {
  if (!isRecord(value)) return null
  const vendor = GPU_VENDORS.find((known) => known === value['vendor'])
  if (!vendor) return null
  return {
    vendor,
    name: cardName(value['name']),
    memoryBytes: amount(value['memoryBytes'], 1, MAX_GPU_BYTES),
    unified: value['unified'] === true
  }
}

/** A `LocalHardware` from data nobody checked yet: every value that is missing or wrong counts as unknown. */
export function checkedHardware(
  value: Record<string, unknown>,
  actual: { platform: string; arch: string }
): LocalHardware {
  const { mustDownloadOllama } = value
  return {
    platform: systemWord(value['platform']) ?? actual.platform,
    arch: systemWord(value['arch']) ?? actual.arch,
    totalRamBytes: amount(value['totalRamBytes'], 1, MAX_BYTES),
    cpuThreads: threads(value['cpuThreads']),
    gpu: checkedGpu(value['gpu']),
    ...(value['gpuRead'] === false && { gpuRead: false as const }),
    freeDiskBytes: amount(value['freeDiskBytes'], 0, MAX_BYTES),
    mustDownloadOllama: typeof mustDownloadOllama === 'boolean' ? mustDownloadOllama : null
  }
}

/**
 * `VOICE_CALENDAR_HARDWARE`: a `LocalHardware` in JSON that the check gives instead, for tests that must not depend on
 * the computer they run on. A value that is missing or wrong in it counts as unknown; no JSON object: no fixed answer.
 */
export function fixedHardware(
  env: Record<string, string | undefined>,
  log?: (message: string) => void,
  actual: { platform: string; arch: string } = { platform: process.platform, arch: process.arch }
): LocalHardware | null {
  const raw = env['VOICE_CALENDAR_HARDWARE']?.trim()
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (isRecord(value)) return checkedHardware(value, actual)
  } catch {
    // not JSON: as if it were not set
  }
  log?.('[llm] VOICE_CALENDAR_HARDWARE is not a JSON object, so the computer is checked')
  return null
}

/** Where an Ollama installed on the computer keeps its models: OLLAMA_MODELS, the user's folder, Linux's service. */
export function ollamaModelDirs(
  env: Record<string, string | undefined>,
  home: string,
  platform: string
): string[] {
  const chosen = env['OLLAMA_MODELS']?.trim()
  return [
    ...(chosen && isAbsolute(chosen) ? [chosen] : []),
    join(home, '.ollama', 'models'),
    ...(platform === 'linux' ? ['/usr/share/ollama/.ollama/models'] : [])
  ]
}

/** The cards in `app.getGPUInfo('basic')`: `gpuDevice[].vendorId`, and on some systems a name. */
function cardsOfGpuInfo(info: unknown): Card[] {
  const devices = isRecord(info) ? info['gpuDevice'] : undefined
  if (!Array.isArray(devices)) return []
  return devices.slice(0, MAX_CARDS).flatMap((device): Card[] => {
    if (!isRecord(device)) return []
    const id = device['vendorId']
    if (typeof id !== 'number' || !Number.isInteger(id) || id < 0 || NO_CARD.has(id)) return []
    const vendor = VENDOR_IDS.get(id) ?? 'other'
    return [{ vendor, name: cardName(device['deviceString']), memoryBytes: null }]
  })
}

/** What `nvidia-smi` printed: a name and the memory in MiB per card. Anything else is passed over. */
export function cardsOfNvidiaSmi(output: string): Card[] {
  return output
    .split(/\r?\n/)
    .slice(0, MAX_CARDS)
    .flatMap((line): Card[] => {
      const comma = line.lastIndexOf(',')
      const text = line.slice(comma + 1).trim()
      if (comma < 0 || !/^\d+(?:\.\d+)?$/.test(text)) return []
      const memoryBytes = amount(Number(text) * 2 ** 20, 1, MAX_GPU_BYTES)
      if (memoryBytes === null) return []
      return [{ vendor: 'nvidia', name: cardName(line.slice(0, comma)), memoryBytes }]
    })
}

/** The card that suits the models best: the one with the most memory, otherwise by maker. */
function bestCard(platform: string, arch: string, cards: readonly Card[]): LocalHardware['gpu'] {
  const apple = cards.find(({ vendor }) => vendor === 'apple')
  // Apple's chips: the graphics use the RAM.
  if (apple || (platform === 'darwin' && arch === 'arm64'))
    return { vendor: 'apple', name: apple?.name ?? null, memoryBytes: null, unified: true }
  const measured = cards
    .filter((card) => card.memoryBytes !== null)
    .sort((a, b) => (b.memoryBytes ?? 0) - (a.memoryBytes ?? 0))
  const card =
    measured[0] ??
    [...cards].sort((a, b) => VENDOR_ORDER.indexOf(a.vendor) - VENDOR_ORDER.indexOf(b.vendor))[0]
  if (!card) return null
  // A reading without a name takes the one Chromium gives a card of the same maker, when there is one card of that maker
  // on both sides: of two (graphics in the processor and a card of its own) the name could be that of the other one.
  const sameMaker = cards.filter((other) => other.vendor === card.vendor)
  const listed = sameMaker.filter((other) => other.memoryBytes === null)
  const onlyOne = listed.length === 1 && sameMaker.length - listed.length <= 1
  const name = card.name ?? (onlyOne ? (listed[0]?.name ?? null) : null)
  return { vendor: card.vendor, name, memoryBytes: card.memoryBytes, unified: false }
}

/** What the promise gives, or null when it fails or takes longer than `ms`. Also when `start` itself throws. */
async function within<T>(start: () => Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), ms)))
  try {
    return await Promise.race([
      Promise.resolve()
        .then(start)
        .catch(() => null),
      late
    ])
  } finally {
    clearTimeout(timer)
  }
}

function runProgram(file: string, args: readonly string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      [...args],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024, encoding: 'utf8' },
      (error, stdout) => (error ? reject(error) : resolve(stdout))
    )
  })
}

export function createHardwareProbe(deps: HardwareProbeDeps): HardwareProbe {
  const platform = deps.platform ?? process.platform
  const arch = deps.arch ?? process.arch
  const timeoutMs = deps.timeoutMs ?? TIMEOUT_MS
  const run = deps.run ?? runProgram
  const readText = deps.readText ?? ((path: string) => readFile(path, 'utf8'))
  const listDir = deps.listDir ?? ((path: string) => readdir(path))
  const measure = deps.statfs ?? ((path: string) => statfs(path))
  let checked: Promise<LocalHardware> | null = deps.fixed ? Promise.resolve(deps.fixed) : null

  function now<T>(read: (() => T) | undefined): T | null {
    try {
      return read ? read() : null
    } catch {
      return null
    }
  }

  /** NVIDIA's own tool, which comes with its driver: none on a Mac. */
  async function nvidiaCards(): Promise<Card[]> {
    if (platform === 'darwin') return []
    const output = await within(() => run('nvidia-smi', NVIDIA_QUERY, timeoutMs), timeoutMs + 500)
    return output === null ? [] : cardsOfNvidiaSmi(output)
  }

  /** The memory that Linux's driver for AMD cards tells; the largest card counts. */
  async function linuxCards(): Promise<Card[]> {
    if (platform !== 'linux') return []
    const names = await within(() => listDir(DRM), timeoutMs)
    const cards = (names ?? []).filter((name) => /^card\d+$/.test(name)).slice(0, MAX_CARDS)
    const read = (card: string, file: string): Promise<string | null> =>
      within(() => readText(posix.join(DRM, card, 'device', file)), timeoutMs)
    const found = await Promise.all(
      cards.map(async (card): Promise<Card | null> => {
        const vram = (await read(card, 'mem_info_vram_total'))?.trim() ?? ''
        const memoryBytes = /^\d+$/.test(vram) ? amount(Number(vram), 1, MAX_GPU_BYTES) : null
        if (memoryBytes === null) return null
        const vendorId = Number.parseInt((await read(card, 'vendor'))?.trim() ?? '', 16)
        // Only AMD's driver writes this file.
        return { vendor: VENDOR_IDS.get(vendorId) ?? 'amd', name: null, memoryBytes }
      })
    )
    return found.filter((card) => card !== null)
  }

  /** `read`: false when Chromium gave no answer and no driver found a card, so that no card is not known either. */
  async function graphics(): Promise<{ gpu: LocalHardware['gpu']; read: boolean }> {
    const gpuInfo = deps.gpuInfo
    const [info, nvidia, linux] = await Promise.all([
      gpuInfo ? within(gpuInfo, timeoutMs) : null,
      nvidiaCards(),
      linuxCards()
    ])
    const gpu = bestCard(platform, arch, [...nvidia, ...linux, ...cardsOfGpuInfo(info)])
    return { gpu, read: gpu !== null || info !== null }
  }

  /** Free bytes where `path` is; undefined: there is no such folder; null: it cannot be measured. */
  async function freeAt(path: string): Promise<number | null | undefined> {
    try {
      const { bavail, bsize } = await measure(path)
      return amount(Number(bavail) * Number(bsize), 0, MAX_BYTES)
    } catch (error) {
      const code = isRecord(error) ? error['code'] : undefined
      return code === 'ENOENT' || code === 'ENOTDIR' ? undefined : null
    }
  }

  /** The folder above `path` that is nearest and can be measured. */
  async function nearestAbove(path: string): Promise<number | null> {
    let dir = path
    for (let step = 0; step < 64; step++) {
      const parent = dirname(dir)
      if (parent === dir) return null
      dir = parent
      const free = await freeAt(dir)
      if (typeof free === 'number') return free
    }
    return null
  }

  /**
   * The app's own folder, else that of an Ollama of the computer, else the disk the app's folder will be made on. When
   * the app has to fetch Ollama itself (`appOnly`), its Ollama keeps the models in the app's folder, whatever other
   * Ollama folders there are.
   */
  async function freeDisk(appOnly: boolean): Promise<number | null> {
    for (const dir of [deps.modelsDir, ...(appOnly ? [] : (deps.otherModelsDirs ?? []))]) {
      const free = await freeAt(dir)
      if (typeof free === 'number') return free
      // It is there but cannot be read (another user's folder): the disk it is on.
      if (free === null) {
        const above = await nearestAbove(dir)
        if (above !== null) return above
      }
    }
    return nearestAbove(deps.modelsDir)
  }

  async function ollamaFirst(): Promise<boolean | null> {
    const ask = deps.mustDownloadOllama
    const answer = ask ? await within(ask, timeoutMs) : null
    return typeof answer === 'boolean' ? answer : null
  }

  async function probe(): Promise<LocalHardware> {
    // Where the models go depends on whether the app fetches Ollama: that is asked first.
    const [{ gpu, read }, [freeDiskBytes, mustDownloadOllama]] = await Promise.all([
      graphics(),
      ollamaFirst().then(
        async (must) => [await within(() => freeDisk(must === true), timeoutMs), must] as const
      )
    ])
    return {
      platform,
      arch,
      totalRamBytes: amount(now(deps.totalMemory ?? totalmem), 1, MAX_BYTES),
      cpuThreads: threads(now(deps.cpuThreads ?? availableParallelism)),
      gpu,
      ...(read ? {} : { gpuRead: false as const }),
      freeDiskBytes,
      mustDownloadOllama
    }
  }

  return {
    check() {
      checked ??= probe().catch((error: unknown) => {
        deps.log?.('[llm] the computer could not be checked', error)
        const unknown: LocalHardware = {
          platform,
          arch,
          totalRamBytes: null,
          cpuThreads: null,
          gpu: null,
          freeDiskBytes: null,
          mustDownloadOllama: null
        }
        return unknown
      })
      return checked
    }
  }
}
