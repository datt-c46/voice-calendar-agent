import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { zstdCompressSync } from 'node:zlib'
import {
  createOllamaRuntime,
  ollamaArchive,
  type OllamaRuntime
} from '../src/main/llm/ollamaRuntime'

/** Answers like Ollama on OLLAMA_HOST, and tells how it was started. */
const PROGRAM = `#!/usr/bin/env node
const http = require('node:http')
const [host, port] = process.env.OLLAMA_HOST.split(':')
http
  .createServer((req, res) => {
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ version: '0.0.0', models: process.env.OLLAMA_MODELS, args: process.argv.slice(2) }))
  })
  .listen(Number(port), host)
`

/** A .tar.zst like Ollama's for Linux: bin/ollama (and lib/ollama/…). */
function archive(withProgram = true, padding = 0): Buffer {
  const from = mkdtempSync(join(tmpdir(), 'ollama-src-'))
  mkdirSync(join(from, 'bin'))
  mkdirSync(join(from, 'lib', 'ollama'), { recursive: true })
  writeFileSync(join(from, 'lib', 'ollama', 'libggml.so'), 'x'.repeat(200_000))
  if (withProgram) {
    writeFileSync(join(from, 'bin', 'ollama'), PROGRAM)
    chmodSync(join(from, 'bin', 'ollama'), 0o755)
  }
  const tar = execFileSync('tar', ['-c', '-C', from, 'bin', 'lib'])
  rmSync(from, { recursive: true, force: true })
  // After its end, which tar stops reading at.
  return zstdCompressSync(Buffer.concat([tar, Buffer.alloc(padding)]))
}

async function freePort(): Promise<number> {
  const server = http.createServer()
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const { port } = server.address() as AddressInfo
  await new Promise((ok) => server.close(ok))
  return port
}

describe("the app's own Ollama", () => {
  const files = new Map<string, Buffer>()
  let server: http.Server
  let site: string
  let dir: string
  let url: string
  let runtime: OllamaRuntime
  const make = (file = 'ollama.tar.zst'): OllamaRuntime =>
    createOllamaRuntime({
      dir,
      url,
      platform: 'linux',
      archive: { name: 'ollama-linux-amd64.tar.zst', bytes: 1 },
      downloadUrl: `${site}/${file}`,
      startTimeoutMs: 10_000
    })

  before(async () => {
    files.set('/ollama.tar.zst', archive())
    files.set('/empty.tar.zst', archive(false))
    files.set('/padded.tar.zst', archive(true, 16 * 1024 * 1024))
    files.set('/broken.tar.zst', Buffer.concat([archive().subarray(0, 300), Buffer.alloc(5000, 7)]))
    server = http.createServer((req, res) => {
      const body = files.get(req.url ?? '')
      if (!body) return void res.writeHead(404).end()
      res.writeHead(200, { 'content-length': body.length })
      // In parts, as from the network.
      const half = Math.floor(body.length / 2)
      res.write(body.subarray(0, half))
      setTimeout(() => res.end(body.subarray(half)), 20)
    })
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
    site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  after(() => new Promise((ok) => server.close(ok)))

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'ollama-app-'))
    url = `http://127.0.0.1:${await freePort()}`
    runtime = make()
  })
  afterEach(() => {
    runtime.stop()
    rmSync(dir, { recursive: true, force: true })
  })

  const ask = async (): Promise<Record<string, unknown> | null> => {
    try {
      return (await (await fetch(`${url}/api/version`)).json()) as Record<string, unknown>
    } catch {
      return null
    }
  }

  it('is downloaded with its progress, unpacked, then started with its models in the folder of the app', async () => {
    assert.equal(runtime.installed(), false)
    assert.equal(await runtime.start(), false)
    const seen: Array<[number, number]> = []
    await runtime.install((done, total) => seen.push([done, total]), new AbortController().signal)
    const size = files.get('/ollama.tar.zst')?.length
    assert.ok(seen.length >= 2, 'more than one step')
    assert.deepEqual(seen.at(-1), [size, size])
    assert.equal(runtime.installed(), true)
    assert.deepEqual(readdirSync(dir), ['runtime'], 'nothing half done is left')

    assert.equal(await runtime.start(), true)
    assert.deepEqual(await ask(), {
      version: '0.0.0',
      models: join(dir, 'models'),
      args: ['serve']
    })
    assert.equal(await runtime.start(), true, 'started once')
    runtime.stop()
    for (let i = 0; i < 100 && (await ask()); i++) await new Promise((ok) => setTimeout(ok, 50))
    assert.equal(await ask(), null, 'ends with the app')
  })

  it('is unpacked even when tar stops reading at the end of the archive', async () => {
    runtime = make('padded.tar.zst')
    await runtime.install(() => undefined, new AbortController().signal)
    assert.equal(runtime.installed(), true)
  })

  it('is found again by the next start of the app', async () => {
    await runtime.install(() => undefined, new AbortController().signal)
    const later = make()
    assert.equal(later.installed(), true)
    assert.equal(await later.start(), true)
    later.stop()
  })

  for (const [file, why] of [
    ['missing.tar.zst', /HTTP 404/],
    ['empty.tar.zst', /no Ollama in it/],
    ['broken.tar.zst', /./]
  ] as const)
    it(`leaves nothing behind when it cannot be got: ${file}`, async () => {
      runtime = make(file)
      await assert.rejects(
        runtime.install(() => undefined, new AbortController().signal),
        why
      )
      assert.equal(runtime.installed(), false)
      assert.deepEqual(readdirSync(dir), [])
    })

  it('stops downloading when told to', async () => {
    const abort = new AbortController()
    const going = runtime.install(() => abort.abort(), abort.signal)
    await assert.rejects(going)
    assert.equal(runtime.installed(), false)
    assert.equal(existsSync(join(dir, 'runtime')), false)
  })

  it('exists for Windows and Linux on x64 only', () => {
    assert.equal(ollamaArchive('linux', 'x64')?.name, 'ollama-linux-amd64.tar.zst')
    assert.equal(ollamaArchive('win32', 'x64')?.name, 'ollama-windows-amd64.zip')
    assert.equal(ollamaArchive('darwin', 'x64'), null)
    assert.equal(ollamaArchive('linux', 'arm64'), null)
    const nowhere = createOllamaRuntime({ dir, url, platform: 'darwin', archive: null })
    assert.equal(nowhere.bytes, null)
  })
})
