/**
 * Downloads the small speech models that run inside the app. Run: pnpm stt:model
 * - resources/stt-vi: Vietnamese speech-to-text, Gipformer 1.5 (77 MB, MIT)
 * - resources/kws-en-zh: English + Chinese wake phrase spotter (9 MB, taken from a 33 MB archive, Apache-2.0)
 */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const resources = join(dirname(fileURLToPath(import.meta.url)), '../resources')

const VIETNAMESE_REVISION = 'dd9227dcd8705c13f33bdbe59728d546ab94480f'
const VIETNAMESE_URL = `https://huggingface.co/g-group-ai-lab/gipformer1.5-68M-rnnt/resolve/${VIETNAMESE_REVISION}`
const VIETNAMESE_FILES = {
  'encoder.int8.onnx': 'b528768939c7711a889be81a718ea7f2ee50d0d2d384d53f399e15b44bd9408c',
  'decoder.onnx': 'ea584ee86d6f74191f934f8b950013adcb2c33483785aa8b1b44fff3a7b30069',
  'joiner.int8.onnx': '12636559d135315f002a1e1b477077d415e888477378db0fd450aee5b21ac551',
  'tokens.txt': 'f536d03c2e95ebd2930cf0abec88e823bd17d3c1933da7ae6a82db3b80605e15'
}
/** The model the app used before this one: no longer read, so its 77 MB are freed. */
const VIETNAMESE_OLD_FILES = [
  'encoder-epoch-12-avg-8.int8.onnx',
  'decoder-epoch-12-avg-8.onnx',
  'joiner-epoch-12-avg-8.int8.onnx'
]

const SPOTTER_NAME = 'sherpa-onnx-kws-zipformer-zh-en-3M-2025-12-20'
const SPOTTER_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/${SPOTTER_NAME}.tar.bz2`
const SPOTTER_FILES = {
  'encoder-epoch-13-avg-2-chunk-16-left-64.int8.onnx':
    '408bbd740838c42d5bf6d1c5b80b3c88b616c7860b92d980328b5b068c76ae48',
  'decoder-epoch-13-avg-2-chunk-16-left-64.onnx':
    '63a22dd60f40fff082ac3e09afa507f6787da36df76ded2fbe145fa233e22c21',
  'joiner-epoch-13-avg-2-chunk-16-left-64.int8.onnx':
    '190d4067b4cc20b72a42a1916e69d92052000fb7051a427ebb1bc72a69207dc1',
  'tokens.txt': '2d3f32311f9b692b964da3c90e830258d3e78e013cb0c992dbfb15cd5a1a71b0',
  'en.phone': 'f7000ec3a90544c0c7c16090d8951779c2b322e14dad5006290f498567d439ea'
}

/* eslint-disable @typescript-eslint/explicit-function-return-type */
/** @param {Buffer} data */
const sha256 = (data) => createHash('sha256').update(data).digest('hex')

/** @param {string} url */
async function download(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

/**
 * Puts the files that are missing or damaged in place; nothing with another checksum is saved.
 * @param {string} folder
 * @param {Record<string, string>} files name → sha256
 * @param {(name: string) => Promise<Buffer>} get
 */
async function install(folder, files, get) {
  const target = join(resources, folder)
  await mkdir(target, { recursive: true })
  for (const [name, expected] of Object.entries(files)) {
    const path = join(target, name)
    const existing = await readFile(path).catch(() => null)
    if (existing && sha256(existing) === expected) {
      console.log(`ok         ${folder}/${name}`)
      continue
    }
    const data = await get(name)
    if (sha256(data) !== expected)
      throw new Error(`${folder}/${name}: checksum mismatch, not saved`)
    await writeFile(`${path}.part`, data)
    await rename(`${path}.part`, path)
    console.log(`downloaded ${folder}/${name} (${(data.length / 1e6).toFixed(1)} MB)`)
  }
}

await install('stt-vi', VIETNAMESE_FILES, (name) => download(`${VIETNAMESE_URL}/${name}`))
for (const name of VIETNAMESE_OLD_FILES) {
  const path = join(resources, 'stt-vi', name)
  if (!(await stat(path).catch(() => null))) continue
  await rm(path)
  console.log(`removed    stt-vi/${name} (the model used before)`)
}

const temp = await mkdtemp(join(tmpdir(), 'stt-model-'))
try {
  /** @type {Promise<void> | undefined} */
  let unpacked
  const unpack = async () => {
    await writeFile(join(temp, 'model.tar.bz2'), await download(SPOTTER_URL))
    const wanted = Object.keys(SPOTTER_FILES).map((name) => `${SPOTTER_NAME}/${name}`)
    await promisify(execFile)('tar', ['-xjf', 'model.tar.bz2', ...wanted], { cwd: temp })
  }
  await install('kws-en-zh', SPOTTER_FILES, async (name) => {
    await (unpacked ??= unpack())
    return readFile(join(temp, SPOTTER_NAME, name))
  })
} finally {
  await rm(temp, { recursive: true, force: true })
}
