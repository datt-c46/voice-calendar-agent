/**
 * What this computer has for the models on it (src/main/llm/hardware.ts), how well each model suits it and which one
 * to take (src/shared/localModels.ts), and the one check per session that the window shares (useLocalHardware).
 */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import {
  cardsOfNvidiaSmi,
  createHardwareProbe,
  fixedHardware,
  ollamaModelDirs,
  type HardwareProbeDeps
} from '../src/main/llm/hardware'
import { createLocalHardwareStore } from '../src/renderer/src/hooks/useLocalHardware'
import { en } from '../src/shared/i18n/en'
import { vi } from '../src/shared/i18n/vi'
import { zh } from '../src/shared/i18n/zh'
import {
  hardwareNow,
  LOCAL_MODELS,
  localAdvice,
  localModelDiskNeed,
  localModelFit,
  localModelFits,
  OLLAMA_PEAK_BYTES,
  recommendedLocalModel,
  type ListedModel,
  type LocalHardware,
  type LocalModelFit,
  type LocalModelId
} from '../src/shared/localModels'

const GIB = 2 ** 30
const MIB = 2 ** 20
const MODELS_DIR = '/home/me/.config/voice-calendar-agent/ollama/models'
const NVIDIA_ARGS = ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits']
const IDS = LOCAL_MODELS.map(({ id }) => id)

const failure = (code: string): Error => Object.assign(new Error(code), { code })

/** A computer where every part of the check is a fake: Linux, 16 GB, 8 threads, no graphics card, 100 GB free. */
function deps(overrides: Partial<HardwareProbeDeps> = {}): HardwareProbeDeps {
  return {
    modelsDir: MODELS_DIR,
    platform: 'linux',
    arch: 'x64',
    totalMemory: () => 16 * GIB,
    cpuThreads: () => 8,
    gpuInfo: async () => ({ gpuDevice: [] }),
    run: async () => {
      throw failure('ENOENT')
    },
    readText: async () => {
      throw failure('ENOENT')
    },
    listDir: async () => [],
    statfs: async () => ({ bavail: 100e9 / 4096, bsize: 4096 }),
    mustDownloadOllama: async () => false,
    timeoutMs: 40,
    ...overrides
  }
}

const check = (overrides: Partial<HardwareProbeDeps> = {}): Promise<LocalHardware> =>
  createHardwareProbe(deps(overrides)).check()

/** The cards of Linux's driver, as /sys/class/drm shows them: `card1` and its outputs. */
function sysfs(cards: Record<string, { vendor?: string; vram?: string }>): {
  listDir: HardwareProbeDeps['listDir']
  readText: HardwareProbeDeps['readText']
} {
  return {
    listDir: async (path) => {
      assert.equal(path, '/sys/class/drm')
      return [
        ...Object.keys(cards).flatMap((card) => [card, `${card}-DP-1`, `${card}-HDMI-A-1`]),
        'renderD128',
        'version'
      ]
    },
    readText: async (path) => {
      const [, card, file] = /^\/sys\/class\/drm\/(card\d+)\/device\/(\w+)$/.exec(path) ?? []
      const text = file === 'vendor' ? cards[card]?.vendor : cards[card]?.vram
      if (text === undefined) throw failure('ENOENT')
      return `${text}\n`
    }
  }
}

/** The computer this was built on: Linux, 16 threads, 31 GB of RAM, an AMD card with 16 GB, about 439 GB free. */
const USER_PC: LocalHardware = {
  platform: 'linux',
  arch: 'x64',
  totalRamBytes: 32_683_668 * 1024,
  cpuThreads: 16,
  gpu: {
    vendor: 'amd',
    name: 'AMD Radeon RX 7800 XT',
    memoryBytes: 17_163_091_968,
    unified: false
  },
  freeDiskBytes: 438_972_837_888,
  mustDownloadOllama: false
}

const machine = (overrides: Partial<LocalHardware>): LocalHardware => ({
  platform: 'linux',
  arch: 'x64',
  totalRamBytes: 16 * GIB,
  cpuThreads: 8,
  gpu: null,
  freeDiskBytes: 200e9,
  mustDownloadOllama: false,
  ...overrides
})

const card = (
  vendor: NonNullable<LocalHardware['gpu']>['vendor'],
  memoryBytes: number | null,
  unified = false
): LocalHardware['gpu'] => ({ vendor, name: null, memoryBytes, unified })

const fitsOf = (hw: LocalHardware): LocalModelFit[] => IDS.map((id) => localModelFit(hw, id))

describe('the check of this computer', () => {
  it('reads the computer it was built on: AMD card from Linux, its name from Chromium', async () => {
    const hardware = await check({
      totalMemory: () => 32_683_668 * 1024,
      cpuThreads: () => 16,
      gpuInfo: async () => ({
        gpuDevice: [
          {
            active: true,
            vendorId: 0x1002,
            deviceId: 0x747e,
            deviceString: 'AMD Radeon RX 7800 XT'
          }
        ]
      }),
      ...sysfs({ card1: { vendor: '0x1002', vram: '17163091968' } }),
      statfs: async () => ({ bavail: 107_171_103, bsize: 4096 })
    })
    assert.deepEqual(hardware, USER_PC)
    assert.deepEqual(fitsOf(hardware), ['good', 'good', 'good', 'good'])
    assert.equal(recommendedLocalModel(hardware), 'qwen3.5:9b')
  })

  it('takes the AMD card with the most memory, and leaves out the outputs of a card', async () => {
    const hardware = await check({
      ...sysfs({
        card0: { vendor: '0x1002', vram: String(512 * MIB) },
        card1: { vendor: '0x1002', vram: String(8 * GIB) },
        card2: { vendor: '0x8086' }
      })
    })
    assert.deepEqual(hardware.gpu, card('amd', 8 * GIB))
  })

  it('asks nvidia-smi, and takes the card with the most memory', async () => {
    const asked: string[][] = []
    const hardware = await check({
      run: async (file, args) => {
        asked.push([file, ...args])
        return 'NVIDIA GeForce GTX 1650, 4096\r\nNVIDIA GeForce RTX 3060, 12288\n'
      },
      gpuInfo: async () => ({ gpuDevice: [{ vendorId: 0x8086 }, { vendorId: 0x10de }] })
    })
    assert.deepEqual(asked, [['nvidia-smi', ...NVIDIA_ARGS]])
    assert.deepEqual(hardware.gpu, {
      vendor: 'nvidia',
      name: 'NVIDIA GeForce RTX 3060',
      memoryBytes: 12 * GIB,
      unified: false
    })
  })

  it('reads only the lines of nvidia-smi it understands', () => {
    assert.deepEqual(cardsOfNvidiaSmi(''), [])
    assert.deepEqual(
      cardsOfNvidiaSmi(
        "NVIDIA-SMI has failed because it couldn't communicate with the NVIDIA driver.\n"
      ),
      []
    )
    assert.deepEqual(
      cardsOfNvidiaSmi(
        [
          'Tesla T4, [N/A]',
          'Broken, -1',
          'Nothing, 0',
          'Too big, 99999999999',
          'Quadro, RTX, 8000, 49152',
          ', 8192',
          'Odd\u0007 name, 6144.5'
        ].join('\n')
      ),
      [
        { vendor: 'nvidia', name: 'Quadro, RTX, 8000', memoryBytes: 48 * GIB },
        { vendor: 'nvidia', name: null, memoryBytes: 8 * GIB },
        { vendor: 'nvidia', name: 'Odd name', memoryBytes: 6144.5 * MIB }
      ]
    )
    // No computer has that many: the rest is a misreading.
    assert.equal(cardsOfNvidiaSmi(Array(40).fill('GPU, 1024').join('\n')).length, 16)
  })

  it('names a card nvidia-smi gives no name by what Chromium says', async () => {
    const hardware = await check({
      run: async () => ', 8192\n',
      gpuInfo: async () => ({ gpuDevice: [{ vendorId: 0x10de, deviceString: 'GeForce RTX 4060' }] })
    })
    assert.deepEqual(hardware.gpu, {
      vendor: 'nvidia',
      name: 'GeForce RTX 4060',
      memoryBytes: 8 * GIB,
      unified: false
    })
    // Two of the same maker: which one was measured is not known, so neither name is taken.
    const two = await check({
      listDir: async () => ['card1'],
      readText: async (path) => {
        if (path.endsWith('mem_info_vram_total')) return String(8 * GIB)
        if (path.endsWith('vendor')) return '0x1002'
        throw failure('ENOENT')
      },
      gpuInfo: async () => ({
        gpuDevice: [
          { vendorId: 0x1002, deviceString: 'AMD Radeon 680M' },
          { vendorId: 0x1002, deviceString: 'AMD Radeon RX 7600S' }
        ]
      })
    })
    assert.deepEqual(two.gpu, { vendor: 'amd', name: null, memoryBytes: 8 * GIB, unified: false })
    // Two measured, one named by Chromium (the one in use, maybe the small one): neither name is taken either.
    const measured = await check({
      listDir: async () => ['card0', 'card1'],
      readText: async (path) => {
        if (path.endsWith('mem_info_vram_total'))
          return String(path.includes('card1') ? 8 * GIB : 512 * 2 ** 20)
        if (path.endsWith('vendor')) return '0x1002'
        throw failure('ENOENT')
      },
      gpuInfo: async () => ({ gpuDevice: [{ vendorId: 0x1002, deviceString: 'AMD Radeon 680M' }] })
    })
    assert.deepEqual(measured.gpu, {
      vendor: 'amd',
      name: null,
      memoryBytes: 8 * GIB,
      unified: false
    })
  })

  it('without nvidia-smi or Linux’s files, knows the card from Chromium, but not its memory', async () => {
    const hardware = await check({
      listDir: async () => {
        throw failure('EACCES')
      },
      gpuInfo: async () => ({
        gpuDevice: [
          { vendorId: 0x8086, deviceString: 'Intel UHD 620' },
          { vendorId: 0x10de, deviceString: 'GeForce MX150' }
        ]
      })
    })
    assert.deepEqual(hardware.gpu, {
      vendor: 'nvidia',
      name: 'GeForce MX150',
      memoryBytes: null,
      unified: false
    })
    const intel = await check({ gpuInfo: async () => ({ gpuDevice: [{ vendorId: 0x8086 }] }) })
    assert.deepEqual(intel.gpu, card('intel', null))
  })

  it('finds no card in what Chromium gives when that is not what it should be', async () => {
    const answers: unknown[] = [
      undefined,
      null,
      'GeForce',
      [],
      { gpuDevice: 'GeForce' },
      { gpuDevice: [null, 42, { vendorId: '0x10de' }, { vendorId: -1 }, { vendorId: 1.5 }] },
      // Drawing in software, or the adapter of a virtual machine.
      {
        gpuDevice: [
          { vendorId: 0 },
          { vendorId: 0x15ad },
          { vendorId: 0x1af4 },
          { vendorId: 0x1414 }
        ]
      }
    ]
    for (const answer of answers) {
      const hardware = await check({ gpuInfo: async () => answer })
      assert.equal(hardware.gpu, null, JSON.stringify(answer))
    }
    const named = await check({
      gpuInfo: async () => ({ gpuDevice: [{ vendorId: 0x1234ab, deviceString: 'x'.repeat(101) }] })
    })
    assert.deepEqual(named.gpu, card('other', null))
  })

  it('goes on without Chromium’s answer when it fails, throws or never comes', async () => {
    const gpuInfos: HardwareProbeDeps['gpuInfo'][] = [
      async () => {
        throw new Error('GPU process gone')
      },
      () => {
        throw new Error('not ready')
      },
      () => new Promise(() => undefined)
    ]
    for (const gpuInfo of gpuInfos) {
      const hardware = await check({ gpuInfo })
      assert.equal(hardware.gpu, null)
      // Not read, which is not the same as none: how fast the models are is not known.
      assert.equal(hardware.gpuRead, false)
      assert.equal(hardware.totalRamBytes, 16 * GIB)
      assert.deepEqual(localAdvice(hardware, null).fits, {
        'qwen3.5:2b': 'unknown',
        'qwen3.5:4b': 'unknown',
        'gemma3:4b': 'unknown',
        'qwen3.5:9b': 'unknown'
      })
    }
    // A driver found the card all the same.
    const nvidia = await check({
      gpuInfo: gpuInfos[0],
      run: async () => 'NVIDIA GeForce RTX 4070, 12282\n'
    })
    assert.equal(nvidia.gpu?.vendor, 'nvidia')
    assert.equal(nvidia.gpuRead, undefined)
    // Chromium answered and found none: there is none.
    assert.equal((await check()).gpuRead, undefined)
  })

  it('does not wait for an nvidia-smi that hangs', async () => {
    const started = Date.now()
    const hardware = await check({ run: () => new Promise(() => undefined) })
    assert.equal(hardware.gpu, null)
    assert.ok(Date.now() - started < 2_000)
  })

  it('on a Mac with Apple’s chip, the graphics share the RAM; nvidia-smi and Linux’s files are not asked', async () => {
    const asked: string[] = []
    const hardware = await check({
      platform: 'darwin',
      arch: 'arm64',
      totalMemory: () => 16 * GIB,
      gpuInfo: async () => ({ gpuDevice: [{ vendorId: 0x106b, deviceString: 'Apple M2' }] }),
      run: async (file) => {
        asked.push(file)
        return ''
      },
      listDir: async (path) => {
        asked.push(path)
        return []
      }
    })
    assert.deepEqual(asked, [])
    assert.deepEqual(hardware.gpu, {
      vendor: 'apple',
      name: 'Apple M2',
      memoryBytes: null,
      unified: true
    })
    // Even when Chromium does not say.
    const quiet = await check({ platform: 'darwin', arch: 'arm64', gpuInfo: async () => null })
    assert.deepEqual(quiet.gpu, { vendor: 'apple', name: null, memoryBytes: null, unified: true })
  })

  it('a Mac with Intel keeps its card, which the models do not use', async () => {
    const hardware = await check({
      platform: 'darwin',
      arch: 'x64',
      gpuInfo: async () => ({ gpuDevice: [{ vendorId: 0x1002, deviceString: 'Radeon Pro 560X' }] })
    })
    assert.deepEqual(hardware.gpu, {
      vendor: 'amd',
      name: 'Radeon Pro 560X',
      memoryBytes: null,
      unified: false
    })
    assert.deepEqual(fitsOf(hardware), ['slow', 'slow', 'slow', 'slow'])
  })

  it('measures the free disk where the models go, or the nearest folder above it', async () => {
    const free = (
      folders: Record<string, number | string>,
      otherModelsDirs: string[] = []
    ): Promise<number | null> =>
      check({
        otherModelsDirs,
        statfs: async (path) => {
          const found = folders[path]
          if (found === undefined) throw failure('ENOENT')
          if (typeof found === 'string') throw failure(found)
          return { bavail: found, bsize: 1 }
        }
      }).then(({ freeDiskBytes }) => freeDiskBytes)

    assert.equal(await free({ [MODELS_DIR]: 50e9 }), 50e9)
    // Not there yet: the disk it will be made on.
    assert.equal(await free({ '/home/me/.config/voice-calendar-agent': 40e9, '/': 1e9 }), 40e9)
    // Another Ollama of the computer keeps them, so its disk counts.
    assert.equal(
      await free({ '/data/ollama': 30e9, '/home/me': 40e9 }, [
        '/data/ollama',
        '/home/me/.ollama/models'
      ]),
      30e9
    )
    // There, but another user's: the disk it is on, before any other folder.
    assert.equal(
      await free(
        {
          [MODELS_DIR]: 'EACCES',
          '/home/me/.config/voice-calendar-agent/ollama': 20e9,
          '/data/ollama': 30e9
        },
        ['/data/ollama']
      ),
      20e9
    )
    // A file where the folder should be: as if there were none.
    assert.equal(
      await free({ [MODELS_DIR]: 'ENOTDIR', '/data/ollama': 30e9 }, ['/data/ollama']),
      30e9
    )
    // The app fetches Ollama itself: its Ollama keeps the models in the app's folder, not in that of another one.
    const appFetches = (
      folders: Record<string, number>,
      otherModelsDirs: string[]
    ): Promise<number | null> =>
      check({
        otherModelsDirs,
        mustDownloadOllama: async () => true,
        statfs: async (path) => {
          const found = folders[path]
          if (found === undefined) throw failure('ENOENT')
          return { bavail: found, bsize: 1 }
        }
      }).then(({ freeDiskBytes }) => freeDiskBytes)
    assert.equal(
      await appFetches({ '/data/ollama': 500e9, '/home/me/.config/voice-calendar-agent': 4e9 }, [
        '/data/ollama'
      ]),
      4e9
    )
    // Nothing can be measured.
    assert.equal(await free({}), null)
    assert.equal(await free({ [MODELS_DIR]: 'EIO', '/': 'EIO' }), null)
  })

  it('counts a measure of the disk that makes no sense as unknown', async () => {
    const answers = [
      { bavail: Number.NaN, bsize: 4096 },
      { bavail: -1, bsize: 4096 },
      { bavail: 2 ** 53, bsize: 4096 },
      null
    ]
    for (const answer of answers) {
      const hardware = await check({
        statfs: async () => answer as unknown as { bavail: number; bsize: number }
      })
      assert.equal(hardware.freeDiskBytes, null, JSON.stringify(answer))
    }
    const thrown = await check({
      statfs: async () => {
        throw 'disk gone'
      }
    })
    assert.equal(thrown.freeDiskBytes, null)
    // A disk that is full is still a measure.
    assert.equal(
      (await check({ statfs: async () => ({ bavail: 0, bsize: 4096 }) })).freeDiskBytes,
      0
    )
  })

  it('counts RAM and threads that make no sense as unknown', async () => {
    const wrong: [() => number, () => number][] = [
      [() => Number.NaN, () => 0],
      [() => -1, () => 1.5],
      [
        () => {
          throw new Error('no')
        },
        () => {
          throw new Error('no')
        }
      ]
    ]
    for (const [totalMemory, cpuThreads] of wrong) {
      const hardware = await check({ totalMemory, cpuThreads })
      assert.equal(hardware.totalRamBytes, null)
      assert.equal(hardware.cpuThreads, null)
    }
  })

  it('tells whether the app would fetch Ollama first, and null when that cannot be told', async () => {
    const answers: [HardwareProbeDeps['mustDownloadOllama'], boolean | null][] = [
      [async () => true, true],
      [async () => false, false],
      [undefined, null],
      [async () => null, null],
      [async () => 'yes' as unknown as boolean, null],
      [
        async () => {
          throw new Error('Ollama did not answer')
        },
        null
      ],
      [() => new Promise(() => undefined), null]
    ]
    for (const [mustDownloadOllama, expected] of answers) {
      assert.equal((await check({ mustDownloadOllama })).mustDownloadOllama, expected)
    }
  })

  it('checks once per session, even when asked twice at once', async () => {
    let reads = 0
    const probe = createHardwareProbe(
      deps({
        totalMemory: () => {
          reads++
          return 8 * GIB
        }
      })
    )
    const [first, second] = await Promise.all([probe.check(), probe.check()])
    assert.equal(first, second)
    assert.equal(await probe.check(), first)
    assert.equal(reads, 1)
  })

  it('gives the fixed answer instead, without looking at the computer', async () => {
    const looked: string[] = []
    const probe = createHardwareProbe(
      deps({
        fixed: USER_PC,
        totalMemory: () => (looked.push('ram'), 1),
        statfs: async () => (looked.push('disk'), { bavail: 1, bsize: 1 }),
        gpuInfo: async () => (looked.push('gpu'), null)
      })
    )
    assert.equal(await probe.check(), USER_PC)
    assert.deepEqual(looked, [])
  })

  it('never throws: what goes wrong makes everything unknown, and is written down', async () => {
    const logged: string[] = []
    const hardware = await check({
      gpuInfo: async () => ({
        get gpuDevice(): never {
          throw new Error('broken')
        }
      }),
      log: (message) => void logged.push(message)
    })
    assert.deepEqual(hardware, {
      platform: 'linux',
      arch: 'x64',
      totalRamBytes: null,
      cpuThreads: null,
      gpu: null,
      freeDiskBytes: null,
      mustDownloadOllama: null
    })
    assert.deepEqual(logged, ['[llm] the computer could not be checked'])
  })
})

describe('where an Ollama of the computer keeps its models', () => {
  it('OLLAMA_MODELS when it is a whole path, the user’s folder, and the service’s folder on Linux', () => {
    assert.deepEqual(ollamaModelDirs({ OLLAMA_MODELS: '/data/ollama' }, '/home/me', 'linux'), [
      '/data/ollama',
      join('/home/me', '.ollama', 'models'),
      '/usr/share/ollama/.ollama/models'
    ])
    assert.deepEqual(ollamaModelDirs({ OLLAMA_MODELS: 'models' }, '/Users/me', 'darwin'), [
      join('/Users/me', '.ollama', 'models')
    ])
    assert.deepEqual(ollamaModelDirs({ OLLAMA_MODELS: '  ' }, '/home/me', 'win32'), [
      join('/home/me', '.ollama', 'models')
    ])
  })
})

describe('VOICE_CALENDAR_HARDWARE', () => {
  const actual = { platform: 'linux', arch: 'x64' }
  const fixed = (
    value: string | undefined,
    log?: (message: string) => void
  ): LocalHardware | null => fixedHardware({ VOICE_CALENDAR_HARDWARE: value }, log, actual)

  it('is a computer for the tests, and what is missing or wrong in it is unknown', () => {
    assert.equal(fixed(undefined), null)
    assert.equal(fixed('  '), null)
    assert.deepEqual(fixed(JSON.stringify(USER_PC)), USER_PC)
    assert.deepEqual(
      fixed(
        JSON.stringify({
          platform: 'Windows 11!',
          totalRamBytes: 8 * GIB,
          cpuThreads: 4.5,
          gpu: { vendor: 'nvidia', name: 'RTX\u0000 3060', memoryBytes: 12 * GIB, unified: 'yes' },
          freeDiskBytes: 0,
          mustDownloadOllama: 'no'
        })
      ),
      {
        platform: 'linux',
        arch: 'x64',
        totalRamBytes: 8 * GIB,
        cpuThreads: null,
        gpu: { vendor: 'nvidia', name: 'RTX 3060', memoryBytes: 12 * GIB, unified: false },
        freeDiskBytes: 0,
        mustDownloadOllama: null
      }
    )
    assert.equal(fixed(JSON.stringify({ gpu: { vendor: 'matrox' } }))?.gpu, null)
    assert.equal(fixed(JSON.stringify({ totalRamBytes: '8 GB' }))?.totalRamBytes, null)
    assert.deepEqual(fixed(JSON.stringify({ platform: 'darwin', arch: 'arm64' })), {
      platform: 'darwin',
      arch: 'arm64',
      totalRamBytes: null,
      cpuThreads: null,
      gpu: null,
      freeDiskBytes: null,
      mustDownloadOllama: null
    })
  })

  it('is passed over, and said so, when it is not a JSON object', () => {
    for (const value of ['{not json', '[1, 2]', '"16 GB"', 'null', '42']) {
      const logged: string[] = []
      assert.equal(
        fixed(value, (message) => void logged.push(message)),
        null,
        value
      )
      assert.equal(logged.length, 1, value)
    }
  })
})

describe('how well each model suits a computer', () => {
  const profiles: {
    name: string
    hw: LocalHardware
    fits: LocalModelFit[]
    recommended: LocalModelId | null
  }[] = [
    {
      name: 'the computer it was built on',
      hw: USER_PC,
      fits: ['good', 'good', 'good', 'good'],
      recommended: 'qwen3.5:9b'
    },
    {
      name: 'a laptop with 8 GB and no graphics card',
      hw: machine({ totalRamBytes: 7.6 * GIB, gpu: null }),
      fits: ['slow', 'slow', 'slow', 'too-weak'],
      recommended: 'qwen3.5:2b'
    },
    {
      name: 'a laptop with 4 GB',
      hw: machine({ totalRamBytes: 4 * GIB, gpu: card('intel', null) }),
      fits: ['too-weak', 'too-weak', 'too-weak', 'too-weak'],
      recommended: null
    },
    {
      name: 'a computer nothing could be read of',
      hw: machine({ totalRamBytes: null, cpuThreads: null, freeDiskBytes: null }),
      fits: ['unknown', 'unknown', 'unknown', 'unknown'],
      recommended: null
    },
    {
      name: 'a full disk',
      hw: machine({ gpu: card('nvidia', 12 * GIB), freeDiskBytes: 3e9 }),
      fits: ['no-room', 'no-room', 'no-room', 'no-room'],
      recommended: null
    },
    {
      name: '16 GB and no graphics card',
      hw: machine({ gpu: null }),
      fits: ['slow', 'slow', 'slow', 'slow'],
      recommended: 'qwen3.5:4b'
    },
    {
      name: 'graphics built into the processor',
      hw: machine({ gpu: card('intel', null) }),
      fits: ['slow', 'slow', 'slow', 'slow'],
      recommended: 'qwen3.5:4b'
    },
    {
      name: 'an NVIDIA card with 4 GB',
      hw: machine({ gpu: card('nvidia', 4 * GIB) }),
      fits: ['slow', 'slow', 'slow', 'slow'],
      recommended: 'qwen3.5:4b'
    },
    {
      name: 'an NVIDIA card with 6 GB',
      hw: machine({ gpu: card('nvidia', 6 * GIB) }),
      fits: ['good', 'good', 'good', 'slow'],
      recommended: 'qwen3.5:4b'
    },
    {
      name: 'an NVIDIA card with 10 GB',
      hw: machine({ gpu: card('nvidia', 10 * GIB) }),
      fits: ['good', 'good', 'good', 'good'],
      recommended: 'qwen3.5:9b'
    },
    {
      name: 'a large card, and 8 GB of RAM: the card holds all of the 9B',
      hw: machine({ totalRamBytes: 8 * GIB, gpu: card('nvidia', 12 * GIB) }),
      fits: ['good', 'good', 'good', 'good'],
      recommended: 'qwen3.5:9b'
    },
    {
      name: 'a card that holds the small ones only, and 8 GB of RAM',
      hw: machine({ totalRamBytes: 8 * GIB, gpu: card('nvidia', 8 * GIB) }),
      fits: ['good', 'good', 'good', 'too-weak'],
      recommended: 'qwen3.5:4b'
    },
    {
      name: 'a large card, but less than 8 GB of RAM',
      hw: machine({ totalRamBytes: 6 * GIB, gpu: card('nvidia', 12 * GIB) }),
      fits: ['too-weak', 'too-weak', 'too-weak', 'too-weak'],
      recommended: null
    },
    {
      name: 'a laptop sold with 16 GB, 2 GB of which the graphics in the processor keep',
      hw: machine({ totalRamBytes: 13.8 * GIB, gpu: null }),
      fits: ['slow', 'slow', 'slow', 'slow'],
      recommended: 'qwen3.5:4b'
    },
    {
      name: 'an NVIDIA card whose memory could not be read',
      hw: machine({ gpu: card('nvidia', null) }),
      fits: ['unknown', 'unknown', 'unknown', 'unknown'],
      recommended: 'qwen3.5:4b'
    },
    {
      name: 'an AMD card on Windows, 8 GB of RAM: the card may hold the 9B',
      hw: machine({ platform: 'win32', totalRamBytes: 8 * GIB, gpu: card('amd', null) }),
      fits: ['unknown', 'unknown', 'unknown', 'unknown'],
      recommended: 'qwen3.5:2b'
    },
    {
      name: 'graphics that could not be read, 8 GB of RAM',
      hw: machine({ totalRamBytes: 7.8 * GIB, gpu: null, gpuRead: false }),
      fits: ['unknown', 'unknown', 'unknown', 'unknown'],
      recommended: 'qwen3.5:2b'
    },
    {
      name: 'a Mac with Intel whose graphics could not be read: the processor all the same',
      hw: machine({ platform: 'darwin', gpu: null, gpuRead: false }),
      fits: ['slow', 'slow', 'slow', 'slow'],
      recommended: 'qwen3.5:4b'
    },
    {
      name: 'a large card, RAM unknown',
      hw: machine({ totalRamBytes: null, gpu: card('nvidia', 12 * GIB) }),
      fits: ['good', 'good', 'good', 'good'],
      recommended: 'qwen3.5:9b'
    },
    {
      name: 'a Mac with Apple’s chip and 8 GB',
      hw: machine({
        platform: 'darwin',
        arch: 'arm64',
        totalRamBytes: 8 * GIB,
        gpu: card('apple', null, true)
      }),
      fits: ['good', 'good', 'good', 'too-weak'],
      recommended: 'qwen3.5:4b'
    },
    {
      name: 'a Mac with Apple’s chip and 16 GB',
      hw: machine({ platform: 'darwin', arch: 'arm64', gpu: card('apple', null, true) }),
      fits: ['good', 'good', 'good', 'good'],
      recommended: 'qwen3.5:9b'
    },
    {
      name: 'a Mac with Intel',
      hw: machine({ platform: 'darwin', gpu: card('amd', 4 * GIB) }),
      fits: ['slow', 'slow', 'slow', 'slow'],
      recommended: 'qwen3.5:4b'
    }
  ]

  for (const { name, hw, fits, recommended } of profiles) {
    it(name, () => {
      assert.deepEqual(fitsOf(hw), fits)
      assert.equal(recommendedLocalModel(hw), recommended)
    })
  }

  it('needs the room of the model and a little more, and that of Ollama when the app fetches it first', () => {
    const hw = machine({ gpu: card('nvidia', 12 * GIB), freeDiskBytes: 6e9 })
    assert.equal(localModelDiskNeed(hw, 'qwen3.5:2b'), 2.68e9 + 1e9)
    assert.equal(localModelFit(hw, 'qwen3.5:2b'), 'good')
    const first = { ...hw, mustDownloadOllama: true }
    assert.equal(localModelDiskNeed(first, 'qwen3.5:2b'), 2.68e9 + 1e9 + OLLAMA_PEAK_BYTES)
    assert.equal(localModelFit(first, 'qwen3.5:2b'), 'no-room')
  })

  it('has a label in every language for each answer', () => {
    const answers: LocalModelFit[] = ['good', 'no-room', 'slow', 'too-weak', 'unknown']
    for (const messages of [vi, en, zh])
      assert.deepEqual(Object.keys(messages.settings.ai.hardware.fit).sort(), answers)
  })
})

describe('the models as the list says now', () => {
  const listed = (
    states: Partial<Record<LocalModelId, string>>,
    runtimeBytes?: number
  ): ListedModel[] =>
    IDS.map((id) => ({
      id,
      state: states[id] ?? 'not-installed',
      ...(runtimeBytes !== undefined && states[id] === undefined ? { runtimeBytes } : {})
    }))

  it('fetches Ollama only while a model of the list says so', () => {
    assert.equal(hardwareNow(USER_PC, null), USER_PC)
    assert.equal(hardwareNow(USER_PC, listed({}, 1.8e9)).mustDownloadOllama, true)
    assert.equal(
      hardwareNow({ ...USER_PC, mustDownloadOllama: true }, listed({})).mustDownloadOllama,
      false
    )
  })

  it('knows nothing without the check', () => {
    assert.deepEqual(Object.values(localModelFits(null, listed({}))), [
      'unknown',
      'unknown',
      'unknown',
      'unknown'
    ])
    assert.deepEqual(localAdvice(null, null), {
      fits: localModelFits(null, null),
      recommended: null,
      tooWeak: false,
      slow: false,
      roomNeeded: null
    })
  })

  it('needs no room for a model that is there already', () => {
    const full = machine({ gpu: card('nvidia', 12 * GIB), freeDiskBytes: 1e9 })
    const fits = localModelFits(full, listed({ 'qwen3.5:2b': 'installed' }))
    assert.deepEqual(Object.values(fits), ['good', 'no-room', 'no-room', 'no-room'])
    const advice = localAdvice(full, listed({ 'qwen3.5:2b': 'installed' }))
    assert.equal(advice.recommended, 'qwen3.5:2b')
    assert.equal(advice.roomNeeded, null)
  })

  it('says how much room the smallest model needs when none fits, Ollama included when it comes with it', () => {
    const full = machine({ gpu: card('nvidia', 12 * GIB), freeDiskBytes: 3e9 })
    assert.equal(localAdvice(full, listed({})).roomNeeded, 2.68e9 + 1e9)
    assert.equal(localAdvice(full, listed({}, 1.8e9)).roomNeeded, 2.68e9 + 1e9 + OLLAMA_PEAK_BYTES)
    assert.equal(localAdvice(full, listed({})).recommended, null)
  })

  it('tells a weak computer to use Cloud, and a slow one that answers take a while', () => {
    const weak = localAdvice(machine({ totalRamBytes: 4 * GIB }), listed({}))
    assert.equal(weak.tooWeak, true)
    assert.equal(weak.recommended, null)
    const laptop = localAdvice(machine({ totalRamBytes: 7.6 * GIB }), listed({}))
    assert.deepEqual([laptop.recommended, laptop.slow, laptop.tooWeak], ['qwen3.5:2b', true, false])
    const pc = localAdvice(USER_PC, listed({ 'qwen3.5:9b': 'installed' }))
    assert.deepEqual([pc.recommended, pc.slow, pc.tooWeak], ['qwen3.5:9b', false, false])
    // As far as anybody knows, it may be fast.
    const unknown = localAdvice(machine({ gpu: card('nvidia', null) }), listed({}))
    assert.deepEqual([unknown.recommended, unknown.slow], ['qwen3.5:4b', false])
  })
})

describe('one check for the whole window', () => {
  const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

  it('asks once, when first needed, and tells everybody', async () => {
    let reads = 0
    const store = createLocalHardwareStore(async () => (reads++, USER_PC))
    assert.deepEqual(store.snapshot(), { hardware: null, loading: true })
    assert.equal(reads, 0)
    let told = 0
    const stop = store.subscribe(() => told++)
    store.subscribe(() => told++)
    await flush()
    assert.equal(reads, 1)
    assert.equal(told, 2)
    assert.deepEqual(store.snapshot(), { hardware: USER_PC, loading: false })
    // The same answer, as React wants it.
    assert.equal(store.snapshot(), store.snapshot())
    stop()
    store.subscribe(() => told++)
    await flush()
    assert.equal(reads, 1)
  })

  it('says null when the check fails, and never throws', async () => {
    const reads: (() => Promise<LocalHardware>)[] = [
      async () => {
        throw new Error('no window.api')
      },
      () => {
        throw new Error('at once')
      }
    ]
    for (const read of reads) {
      const store = createLocalHardwareStore(read)
      store.subscribe(() => undefined)
      await flush()
      assert.deepEqual(store.snapshot(), { hardware: null, loading: false })
    }
  })
})
