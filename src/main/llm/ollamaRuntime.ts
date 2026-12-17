/**
 * Ollama for a computer that has none: the app downloads Ollama's own build for Windows or Linux (x64) into its data
 * folder once, and runs it on loopback while the app runs. Its models go to the same folder. A computer that has
 * Ollama already keeps using that one.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform, type Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createZstdDecompress } from 'node:zlib'

export const OLLAMA_VERSION = 'v0.40.23'

/** Ollama's archive for this computer, and its size; null: it has none. */
export function ollamaArchive(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): { name: string; bytes: number } | null {
  if (arch !== 'x64') return null
  if (platform === 'linux') return { name: 'ollama-linux-amd64.tar.zst', bytes: 1_761_554_062 }
  if (platform === 'win32') return { name: 'ollama-windows-amd64.zip', bytes: 1_819_531_063 }
  return null
}

export interface OllamaRuntime {
  /** Size of the download; null: the app cannot get Ollama for this computer. */
  readonly bytes: number | null
  /** Whether the app's own Ollama is on the disk. */
  installed(): boolean
  /** Starts the app's own Ollama unless it runs; true once it answers. Never throws. */
  start(): Promise<boolean>
  /** Downloads and unpacks Ollama. Throws why it could not. */
  install(onProgress: (done: number, total: number) => void, signal: AbortSignal): Promise<void>
  /** Ends the Ollama that the app started. */
  stop(): void
}

export interface OllamaRuntimeDeps {
  /** Where Ollama and its models go: a folder of the app's data. */
  dir: string
  /** The loopback address Ollama answers on. */
  url: string
  /** Where the archive comes from: Ollama's release on GitHub. */
  downloadUrl?: string
  archive?: { name: string; bytes: number } | null
  platform?: NodeJS.Platform
  fetch?: typeof fetch
  startTimeoutMs?: number
  log?: (message: string, error?: unknown) => void
}

/** The program in the unpacked archive: `bin/ollama` on Linux, `ollama.exe` on Windows. */
function programIn(folder: string, platform: NodeJS.Platform): string | null {
  const names = platform === 'win32' ? ['ollama.exe', 'bin/ollama.exe'] : ['bin/ollama', 'ollama']
  return names.map((name) => join(folder, name)).find((path) => existsSync(path)) ?? null
}

/** Waits for a program to end; throws unless it ends well. */
function finished(child: ChildProcess, what: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let said = ''
    child.stderr?.on('data', (chunk: Buffer) => (said = (said + chunk.toString()).slice(-500)))
    child.on('error', reject)
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`${what} ended with ${code}: ${said.trim()}`))
    )
  })
}

export function createOllamaRuntime(deps: OllamaRuntimeDeps): OllamaRuntime {
  const platform = deps.platform ?? process.platform
  const archive = deps.archive === undefined ? ollamaArchive(platform) : deps.archive
  const fetchImpl = deps.fetch ?? fetch
  const startTimeoutMs = deps.startTimeoutMs ?? 30_000
  const folder = join(deps.dir, 'runtime')
  const host = new URL(deps.url).host
  let child: ChildProcess | null = null
  let starting: Promise<boolean> | null = null
  /** A program that ends at once is not started again and again. */
  let lastStart = 0

  async function answers(): Promise<boolean> {
    try {
      return (await fetchImpl(`${deps.url}/api/version`, { signal: AbortSignal.timeout(2_000) })).ok
    } catch {
      return false
    }
  }

  async function startNow(): Promise<boolean> {
    if (await answers()) return true
    const program = programIn(folder, platform)
    if (!program) return false
    if (!child || child.exitCode !== null || child.signalCode !== null) {
      if (Date.now() - lastStart < 15_000) return false
      lastStart = Date.now()
      const started = spawn(program, ['serve'], {
        env: { ...process.env, OLLAMA_HOST: host, OLLAMA_MODELS: join(deps.dir, 'models') },
        stdio: ['ignore', 'ignore', 'pipe'],
        windowsHide: true
      })
      started.stderr?.resume()
      started.on('error', (error) => deps.log?.('[llm] Ollama did not start', error))
      child = started
    }
    const until = Date.now() + startTimeoutMs
    while (Date.now() < until) {
      if (await answers()) return true
      if (child.exitCode !== null) return false
      await new Promise((ok) => setTimeout(ok, 250))
    }
    return false
  }

  async function unpack(file: string, into: string): Promise<void> {
    if (platform === 'win32') {
      // tar.exe of Windows 10 and 11 reads zip files.
      const tar = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tar.exe')
      if (existsSync(tar)) {
        const unzip = spawn(tar, ['-xf', file, '-C', into], { windowsHide: true })
        return finished(unzip, 'tar')
      }
      const quoted = (path: string): string => `'${path.replaceAll("'", "''")}'`
      const command = `Expand-Archive -LiteralPath ${quoted(file)} -DestinationPath ${quoted(into)} -Force`
      const shell = spawn('powershell.exe', ['-NoProfile', '-Command', command], {
        windowsHide: true
      })
      return finished(shell, 'Expand-Archive')
    }
    const tar = spawn('tar', ['-x', '-C', into], { stdio: ['pipe', 'ignore', 'pipe'] })
    const exited = finished(tar, 'tar')
    const stdin = tar.stdin as Writable
    // tar stops reading at the end of the archive, before the padding after it: its exit code says how it went.
    stdin.on('error', () => undefined)
    const unzstd = createZstdDecompress()
    const reading = pipeline(createReadStream(file), unzstd).then(
      () => null,
      (error: unknown) => {
        tar.kill()
        return error
      }
    )
    unzstd.pipe(stdin)
    try {
      await exited
    } catch (error) {
      unzstd.destroy()
      throw (await reading) ?? error
    } finally {
      unzstd.destroy()
    }
  }

  return {
    bytes: archive?.bytes ?? null,

    installed: () => programIn(folder, platform) !== null,

    start() {
      starting ??= startNow()
        .catch((error: unknown) => {
          deps.log?.('[llm] Ollama did not start', error)
          return false
        })
        .finally(() => (starting = null))
      return starting
    },

    async install(onProgress, signal) {
      if (!archive) throw new Error(`no Ollama for ${platform}`)
      const url =
        deps.downloadUrl ??
        `https://github.com/ollama/ollama/releases/download/${OLLAMA_VERSION}/${archive.name}`
      const file = join(deps.dir, `${archive.name}.part`)
      const unpacked = join(deps.dir, 'runtime.part')
      await mkdir(deps.dir, { recursive: true })
      try {
        const res = await fetchImpl(url, { signal })
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} for ${url}`)
        const total = Number(res.headers.get('content-length')) || archive.bytes
        let done = 0
        const counted = new Transform({
          transform(chunk: Buffer, _encoding, next) {
            done += chunk.length
            onProgress(done, total)
            next(null, chunk)
          }
        })
        const body = Readable.fromWeb(res.body as import('node:stream/web').ReadableStream)
        await pipeline(body, counted, createWriteStream(file), { signal })
        await rm(unpacked, { recursive: true, force: true })
        await mkdir(unpacked, { recursive: true })
        await unpack(file, unpacked)
        if (!programIn(unpacked, platform)) throw new Error('the archive has no Ollama in it')
        await rm(folder, { recursive: true, force: true })
        await rename(unpacked, folder)
      } finally {
        await rm(file, { force: true })
        await rm(unpacked, { recursive: true, force: true })
      }
    },

    stop() {
      const running = child
      child = null
      if (!running || running.exitCode !== null || running.pid === undefined) return
      if (platform === 'win32') {
        // Ollama's own programs, one per model, end with it.
        spawn('taskkill', ['/pid', String(running.pid), '/T', '/F'], { windowsHide: true })
      } else running.kill()
    }
  }
}
