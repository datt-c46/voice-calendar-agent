/**
 * The tab Appearance in the real app: colours, the picture behind the app and how it is blurred, and whether everything
 * can still be read. Needs a display (skipped otherwise). Run: pnpm test:e2e
 */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, afterEach, before, describe, it } from 'node:test'
import { promisify } from 'node:util'
import { mainHue } from '../../src/renderer/src/look/colour'
import { MAX_PICTURE_MB } from '../../src/renderer/src/look/pictures'
import { READABLE } from '../../src/renderer/src/look/legibility'
import { PALETTE_IDS } from '../../src/renderer/src/look/palettes'
import { SCENE_IDS, SCENES } from '../../src/renderer/src/look/scenes'
import { vi } from '../../src/shared/i18n/vi'
import { startE2EBackend, type E2EBackend } from './backendHarness'
import { launchApp, type ElectronApp } from './electronApp'
import { shownTexts } from './legibility'
import { button, click, element, field, hasText, pressKey, settled, viewport } from './page'

const APP_DIR = resolve(__dirname, '../..')
const hasDisplay =
  process.platform !== 'linux' || !!process.env['DISPLAY'] || !!process.env['WAYLAND_DISPLAY']

const t = vi.settings.appearance
const ROOT = 'document.documentElement'
const STORED = `JSON.parse(localStorage.getItem('voice-calendar-device'))`
const canvas = element('canvas.backdrop')
const cssVar = (name: string): string =>
  `${ROOT}.style.getPropertyValue(${JSON.stringify(name)}).trim()`

describe('appearance (GUI)', { skip: hasDisplay ? false : 'no display', timeout: 300_000 }, () => {
  let backend: E2EBackend
  let app: ElectronApp
  let failures = 0
  const logs: string[] = []
  const work = mkdtempSync(join(tmpdir(), 'vca-look-e2e-'))
  const email = `look-${randomUUID().slice(0, 8)}@example.com`

  const launch = async (): Promise<void> => {
    app = await launchApp({
      appDir: APP_DIR,
      configHome: join(work, 'config'),
      env: { VOICE_BACKEND_URL: backend.url, VOICE_BACKEND_DEV_EMAIL: email }
    })
    await app.waitFor(element('.command-input'), 'the app')
    await viewport(app, 1280, 800)
  }
  const dialogOpen = element('dialog[open] .settings')
  const open = async (name: string = vi.settings.tabs.appearance): Promise<void> => {
    if (!(await app.evaluate(`!!${dialogOpen}`)))
      await click(app, button(vi.header.settings, '.app-header'), 'settings')
    await click(app, button(name, '.settings-tabs'), name)
    await app.waitFor(hasText(name), name)
  }
  const close = async (): Promise<void> => {
    await click(app, button(vi.app.close, 'dialog'), 'close')
    await app.waitFor(`!${dialogOpen}`, 'settings closed')
  }
  const pick = async (label: string): Promise<void> => {
    await click(app, field(label), label)
    await app.waitFor(`${field(label)}.checked`, `${label} is chosen`)
  }
  const slide = async (label: string, key: 'Home' | 'End'): Promise<void> => {
    await app.waitFor(field(label), label)
    await app.evaluate(`${field(label)}.focus()`)
    await pressKey(app, key)
  }
  /** The picture behind the app, as small as it takes to judge it. */
  const backdrop = async (): Promise<Uint8ClampedArray> =>
    new Uint8ClampedArray(
      await app.evaluate<number[]>(`(() => {
        const small = new OffscreenCanvas(64, 40)
        const context = small.getContext('2d')
        context.drawImage(${canvas}, 0, 0, 64, 40)
        return [...context.getImageData(0, 0, 64, 40).data]
      })()`)
    )
  const shown = (id: string): Promise<void> =>
    app.waitFor(`${ROOT}.dataset.backdrop === '${id}' && ${canvas}.width > 1`, `the picture ${id}`)
  /** Picks a file as the system's dialog would. */
  const choose = async (path: string): Promise<void> => {
    const { root } = await app.cdp<{ root: { nodeId: number } }>('DOM.getDocument')
    const { nodeId } = await app.cdp<{ nodeId: number }>('DOM.querySelector', {
      nodeId: root.nodeId,
      selector: '.settings-panels input[type=file]'
    })
    await app.cdp('DOM.setFileInputFiles', { nodeId, files: [path] })
  }
  /** A picture of `width` x `height`, painted by code that has `context`. */
  const paint = async (
    name: string,
    width: number,
    height: number,
    code: string
  ): Promise<string> => {
    const data = await app.evaluate<string>(`(() => {
      const canvas = document.createElement('canvas')
      canvas.width = ${width}
      canvas.height = ${height}
      const context = canvas.getContext('2d')
      ${code}
      return canvas.toDataURL('image/png').split(',')[1]
    })()`)
    const path = join(work, name)
    writeFileSync(path, Buffer.from(data, 'base64'))
    return path
  }
  /** Black and white squares, large enough to be seen through every panel. */
  const squares = (): Promise<string> =>
    paint(
      'squares.png',
      1280,
      800,
      `for (let x = 0; x < 8; x++) for (let y = 0; y < 5; y++) {
        context.fillStyle = (x + y) % 2 ? '#000' : '#fff'
        context.fillRect(x * 160, y * 160, 160, 160)
      }`
    )
  const keptPictures = (): Promise<{ type: string; width: number; height: number }[]> =>
    app.evaluate(`(async () => {
      const ask = (request) => new Promise((done, failed) => {
        request.onsuccess = () => done(request.result)
        request.onerror = () => failed(request.error)
      })
      const database = await ask(indexedDB.open('voice-calendar-pictures'))
      const blobs = await ask(database.transaction('pictures').objectStore('pictures').getAll())
      database.close()
      return Promise.all(blobs.map(async (blob) => {
        const { width, height } = await createImageBitmap(blob)
        return { type: blob.type, width, height }
      }))
    })()`)

  before(async () => {
    await promisify(execFile)('npx', ['electron-vite', 'build'], {
      cwd: APP_DIR,
      timeout: 240_000
    })
    backend = await startE2EBackend({ INTENT_EXTRACTOR: 'hybrid', RATE_LIMIT_MAX: '1000' })
    await launch()
    await click(app, button(vi.header.signInDev), 'dev sign-in')
    await app.waitFor(`${hasText(email)} && ${hasText(vi.app.signedInLocal)}`, 'signed in')
  })

  afterEach(async (context) => {
    const { passed } = context as unknown as { passed?: boolean }
    if (passed === false && failures++ < 3) {
      const file = join(work, `failure-${failures}.png`)
      await app?.screenshot(file).catch(() => undefined)
      console.error(`screenshot: ${file}\nrenderer logs:\n${app?.logs.slice(-20).join('\n')}`)
    }
  })

  after(async () => {
    await app?.close()
    await backend?.stop()
    if (failures === 0) rmSync(work, { recursive: true, force: true })
  })

  it('has colour themes that change the app, each easy to read in light and dark', async () => {
    const before = await app.evaluate<string>(`getComputedStyle(${element('.send-btn')}).color`)
    assert.ok(before)
    for (const theme of ['light', 'dark'] as const) {
      await open()
      await pick(t.themes[theme])
      await app.waitFor(`${ROOT}.dataset.theme === '${theme}'`, theme)
      const seen = new Set<string>()
      for (const palette of PALETTE_IDS) {
        await open()
        await pick(t.palettes[palette])
        seen.add(await app.evaluate(`getComputedStyle(${element('.settings-tab svg')}).color`))
        for (const { text, ratio } of await shownTexts(app, 'dialog[open]'))
          assert.ok(ratio >= 4.45, `"${text}" in ${palette}, ${theme}: ${ratio.toFixed(2)}`)
      }
      assert.equal(seen.size, PALETTE_IDS.length, 'every one looks different')
    }
    await pick(t.palettes.own)
    const tone = `getComputedStyle(${element('.look-swatch[data-palette=own] i')}).backgroundImage`
    await slide(t.hue, 'Home')
    await app.waitFor(`${STORED}.hue === 0`, 'the first hue')
    const first = await app.evaluate<string>(tone)
    await slide(t.hue, 'End')
    await app.waitFor(`${STORED}.hue === 359`, 'the last hue')
    assert.notEqual(await app.evaluate<string>(tone), first)
    await pick(t.palettes.jade)
    await pick(t.themes.light)
  })

  it('has ready-made backgrounds, in a version for light and one for dark', async () => {
    await open()
    assert.equal(await app.evaluate(`!!${field(t.palettes.picture)}`), false, 'nothing to follow')
    for (const theme of ['light', 'dark'] as const) {
      await pick(t.themes[theme])
      const seen = new Set<string>()
      for (const id of SCENE_IDS) {
        await pick(t.backdrops[id])
        await shown(id)
        // The scene of the other theme, or the one before, may still be there for a moment.
        let off = 360
        for (let i = 0; i < 40 && off > 40; i++) {
          const hue = mainHue(await backdrop())
          off = hue === null ? 360 : Math.abs(((hue - SCENES[id].hue[theme] + 540) % 360) - 180)
          if (off > 40) await new Promise((r) => setTimeout(r, 50))
        }
        assert.ok(off <= 40, `${id} in ${theme}: the colours that follow it are ${off}° off`)
        seen.add((await backdrop()).join())
      }
      assert.equal(seen.size, SCENE_IDS.length)
    }
    await pick(t.themes.light)
    await pick(t.backdrops.sea)
    await pick(t.palettes.picture)
    await app.waitFor(`${cssVar('--turn')} === '${SCENES.sea.hue.light - 185}'`, 'its colours')
    await pick(t.backdrops.none)
    await app.waitFor(`!${ROOT}.dataset.backdrop && ${canvas}.width === 0`, 'no picture')
    assert.equal(
      await app.evaluate(`${field(t.palettes.jade)}.checked`),
      true,
      'colours of its own'
    )
  })

  it('blurs it and weakens it, as far as chosen', async () => {
    await open()
    await pick(t.backdrops.leaves)
    await shown('leaves')
    /** How much neighbouring pixels differ, in the middle of the picture at its own size. */
    const detail = (): Promise<number> =>
      app.evaluate(`(() => {
        const small = new OffscreenCanvas(640, 400)
        const context = small.getContext('2d')
        context.drawImage(${canvas}, 0, 0, 640, 400)
        const { data } = context.getImageData(0, 0, 640, 400)
        let sum = 0
        for (let i = 4; i < data.length; i += 4) sum += Math.abs(data[i] - data[i - 4])
        return sum / (640 * 400)
      })()`)
    const size = `${canvas}.width`
    await slide(t.blur, 'Home')
    await app.waitFor(`${STORED}.backdropBlur === 0 && ${size} === 1920`, 'sharp')
    const sharp = await detail()
    await slide(t.blur, 'End')
    await app.waitFor(`${STORED}.backdropBlur === 100 && ${size} < 400`, 'blurred')
    const soft = await detail()
    assert.ok(soft < sharp / 3, `${soft} against ${sharp}`)

    await slide(t.strength, 'Home')
    await app.waitFor(`getComputedStyle(${canvas}).opacity === '0.1'`, 'hardly seen')
    for (const name of ['--box-cover', '--message-cover', '--own-cover']) {
      const faint = Number.parseFloat(await app.evaluate<string>(cssVar(name)))
      assert.ok(faint >= 90, `not clearer through it than beside it: ${name} ${faint}`)
    }
    await slide(t.strength, 'End')
    await app.waitFor(`getComputedStyle(${canvas}).opacity === '1'`, 'fully seen')
  })

  it('takes a picture of the user, kept on this machine only', async () => {
    await open()
    const large = await paint(
      'large.png',
      3200,
      2000,
      `context.fillStyle = '#2f5fd0'; context.fillRect(0, 0, 3200, 2000)
       context.fillStyle = '#ffffff'; context.fillRect(400, 400, 900, 500)`
    )
    const requests = backend.count('POST', /./)
    await choose(large)
    await app.waitFor(hasText(t.pictureSet), 'taken')
    await shown('own')
    assert.equal(await app.evaluate(`${field(t.backdrops.own)}.checked`), true)
    assert.deepEqual(await keptPictures(), [{ type: 'image/webp', width: 2560, height: 1600 }])
    assert.equal(backend.count('POST', /./), requests, 'nothing is sent')
    await pick(t.palettes.picture)
    const hue = await app.evaluate<number>(`${STORED}.pictureHue`)
    assert.ok(Math.abs(hue - 263) < 10, `blue: ${hue}`)

    // What is no picture changes nothing.
    const text = join(work, 'notes.jpg')
    writeFileSync(text, 'not a picture')
    const before = await app.evaluate<string>(`${STORED}.pictureId`)
    await choose(text)
    await app.waitFor(hasText(t.pictureProblems.unreadable), 'refused')
    const huge = join(work, 'huge.png')
    writeFileSync(huge, '')
    truncateSync(huge, MAX_PICTURE_MB * 1024 * 1024 + 1)
    await choose(huge)
    await app.waitFor(hasText(t.pictureProblems.tooLarge), 'too large')
    assert.ok(t.pictureProblems.tooLarge.includes(String(MAX_PICTURE_MB)))
    assert.equal(await app.evaluate(`${STORED}.pictureId`), before)

    // Another one takes its place.
    await choose(await squares())
    await app.waitFor(`${STORED}.pictureId !== ${JSON.stringify(before)}`, 'another picture')
    assert.deepEqual(await keptPictures(), [{ type: 'image/webp', width: 1280, height: 800 }])
    assert.equal(await app.evaluate(`${STORED}.pictureHue`), null, 'no colour in it')
    await close()
  })

  it('shows through the boxes and through the messages, each by itself as far as chosen', async () => {
    await open()
    await choose(
      await paint(
        'blue.png',
        1280,
        800,
        `context.fillStyle = '#2f5fd0'; context.fillRect(0, 0, 1280, 800)`
      )
    )
    await app.waitFor(`Math.abs(${STORED}.pictureHue - 263) < 10`, 'a picture in one colour')
    await close()
    await app.typeCommand('Ngày mai tôi có lịch gì?')
    await app.waitFor(element('.chat-message.assistant .intent-tag'), 'an answer')
    const places = {
      box: ['.app-header', '.voice-card', '.agenda-panel', '.suggestions-container'],
      message: ['.chat-message.user .message-box', '.chat-message.assistant .message-bubble']
    }
    /** Where the last of them shows its ground and no text: in the lower left corner. */
    const ground = (selector: string): Promise<number[]> =>
      app.evaluate(`(() => {
        const { left, bottom } = [...document.querySelectorAll('${selector}')].at(-1).getBoundingClientRect()
        return [Math.round(left + 5), Math.round(bottom - 5)]
      })()`)
    const drawn = async (): Promise<Record<string, number[]>> => {
      await settled(app)
      const { data } = await app.cdp<{ data: string }>('Page.captureScreenshot', { format: 'png' })
      const colours: Record<string, number[]> = {}
      for (const selector of Object.values(places).flat()) {
        const [x, y] = await ground(selector)
        colours[selector] = await app.evaluate(`(async () => {
          const image = new Image()
          image.src = 'data:image/png;base64,${data}'
          await image.decode()
          const context = new OffscreenCanvas(1, 1).getContext('2d')
          context.drawImage(image, ${-x}, ${-y})
          return [...context.getImageData(0, 0, 1, 1).data]
        })()`)
      }
      return colours
    }
    const set = async (label: string, key: 'Home' | 'End'): Promise<void> => {
      await open()
      await slide(label, key)
      await close()
    }
    await set(t.boxGlass, 'Home')
    await set(t.messageGlass, 'Home')
    await app.waitFor(`${cssVar('--box-cover')} === '100.0%'`, 'solid boxes')
    const solid = await drawn()
    const changed = (now: Record<string, number[]>, selector: string): boolean =>
      Math.hypot(...now[selector].map((value, i) => value - solid[selector][i])) > 12
    for (const [label, clear, others] of [
      [t.boxGlass, places.box, places.message],
      [t.messageGlass, places.message, places.box]
    ] as const) {
      await set(label, 'End')
      const now = await drawn()
      for (const one of clear) assert.ok(changed(now, one), `${one} lets the picture through`)
      for (const one of others) assert.ok(!changed(now, one), `${one} stays as it is`)
      await set(label, 'Home')
    }
    await app.waitFor(`${cssVar('--message-outline')} === 'none'`, 'no outline without a need')

    await open()
    const blue = await app.evaluate<string>(`${STORED}.pictureId`)
    await choose(await squares())
    await app.waitFor(`${STORED}.pictureId !== ${JSON.stringify(blue)}`, 'the worst picture again')
    await close()
  })

  it('keeps every text easy to read over the worst picture', async () => {
    await open()
    await pick(t.palettes.jade)
    await slide(t.blur, 'Home')
    await slide(t.strength, 'End')
    await close()
    const check = async (state: string): Promise<void> => {
      const texts = await shownTexts(app)
      assert.ok(texts.length > 5, state)
      const bad = texts.filter(({ ratio }) => ratio < 4.45)
      assert.deepEqual(bad, [], state)
    }
    const look = (theme: 'light' | 'dark', palette: string): Promise<unknown> =>
      app.evaluate(
        `localStorage.setItem('voice-calendar-device', JSON.stringify({ ...${STORED}, theme: '${theme}', palette: '${palette}', boxGlass: ${READABLE}, messageGlass: ${READABLE} }))`
      )
    const reload = async (): Promise<void> => {
      const origin = await app.evaluate<number>('performance.timeOrigin')
      await app.cdp('Page.reload')
      await app.waitFor(
        `performance.timeOrigin !== ${origin} && ${hasText(email)} && ${ROOT}.dataset.backdrop === 'own'`,
        'loaded again'
      )
      await app.waitFor(`getComputedStyle(${canvas}).opacity === '1'`, 'the picture is there')
    }
    for (const theme of ['light', 'dark'] as const)
      for (const palette of ['jade', 'rose']) {
        await look(theme, palette)
        await reload()
        for (const width of [1280, 900, 640, 360]) {
          await viewport(app, width, 800)
          await check(`nothing said yet, ${theme}, ${palette}, ${width} px`)
        }
        await viewport(app, 1280, 800)
        await app.typeCommand('Ngày mai tôi có lịch gì?')
        await app.waitFor(element('.chat-message.assistant .intent-tag'), 'an answer')
        for (const width of [1280, 360]) {
          await viewport(app, width, 800)
          await check(`an answer, ${theme}, ${palette}, ${width} px`)
        }
        await viewport(app, 1280, 800)
      }
    assert.equal(await app.evaluate(`${ROOT}.scrollWidth <= innerWidth`), true)
  })

  it('stops everything that moves, when the user or the system wants it', async () => {
    const moving = `['', '::before', '::after'].flatMap((part) =>
      [...document.querySelectorAll('body *')].filter((el) => {
        const { transitionDuration, animationName } = getComputedStyle(el, part)
        return parseFloat(transitionDuration) > 0 || animationName !== 'none'
      })).length`
    const system = (value: string): Promise<unknown> =>
      app.cdp('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-motion', value }]
      })
    // The newest message comes into view by a smooth scroll, or at once.
    await app.evaluate(`(() => {
      const scrollTo = HTMLElement.prototype.scrollTo
      HTMLElement.prototype.scrollTo = function (to) {
        if (to.behavior === 'smooth') window.__smooth = (window.__smooth ?? 0) + 1
        return scrollTo.call(this, to)
      }
    })()`)
    const ask = async (): Promise<number> => {
      const answers = `document.querySelectorAll('.chat-message.assistant .intent-tag').length`
      const before = await app.evaluate<number>(`window.__smooth = 0, ${answers}`)
      await app.typeCommand('Ngày mai tôi có lịch gì?')
      await app.waitFor(`${answers} > ${before}`, 'an answer')
      const atEnd = `(({ scrollHeight, scrollTop, clientHeight }) => scrollHeight - scrollTop - clientHeight <= 1)(${element('.chat-feed')})`
      await app.waitFor(atEnd, 'the newest message')
      return app.evaluate<number>('window.__smooth')
    }
    await viewport(app, 900, 480)
    assert.ok((await app.evaluate<number>(moving)) > 5)
    await ask()
    assert.ok((await ask()) > 0, 'scrolls smoothly')

    await system('reduce')
    await app.waitFor(`${ROOT}.dataset.motion === 'off'`, 'the system wants no motion')
    assert.equal(await app.evaluate(moving), 0)
    await system('no-preference')
    await app.waitFor(`!${ROOT}.dataset.motion`, 'it moves again')

    await viewport(app, 1280, 800)
    await open()
    await click(app, field(t.animations), 'animations')
    await app.waitFor(`${ROOT}.dataset.motion === 'off'`, 'nothing moves')
    assert.equal(await app.evaluate(moving), 0)
    await close()
    await viewport(app, 900, 480)
    assert.equal(await ask(), 0, 'jumps')
    await viewport(app, 1280, 800)
  })

  it('is there again after a restart, from the first moment on', async () => {
    await new Promise((r) => setTimeout(r, 500))
    logs.push(...app.logs)
    await app.close()
    await launch()
    await shown('own')
    assert.deepEqual(
      await app.evaluate(
        `[${ROOT}.dataset.theme, ${ROOT}.dataset.motion, ${cssVar('--turn')}, ${canvas}.width]`
      ),
      ['dark', 'off', '165', 1280]
    )
    await app.waitFor(hasText(email), 'still signed in')
  })

  it('goes back to the original look, with the own picture still to choose', async () => {
    await open()
    await click(app, button(t.resetRun, '.settings-panels'), 'restore')
    await app.waitFor(`!${ROOT}.dataset.backdrop && !${ROOT}.dataset.motion`, 'the original look')
    assert.equal(await app.evaluate(cssVar('--turn')), '0')
    await pick(t.backdrops.own)
    await shown('own')
    await click(app, button(t.removePicture, '.settings-panels'), 'delete the picture')
    await app.waitFor(`${hasText(t.pictureRemoved)} && !${ROOT}.dataset.backdrop`, 'deleted')
    assert.equal(await app.evaluate(`!!${field(t.backdrops.own)}`), false)
    assert.deepEqual(await keptPictures(), [])
  })

  it('does without a picture whose storage was cleared, and forgets it with the machine', async () => {
    await open()
    await choose(await squares())
    await shown('own')
    await app.evaluate(
      `localStorage.setItem('voice-calendar-device', JSON.stringify({ ...${STORED}, pictureId: 'gone' }))`
    )
    logs.push(...app.logs)
    await app.close()
    await launch()
    await app.waitFor(`${STORED}.backdrop === 'none' && ${STORED}.pictureId === ''`, 'no picture')

    await open()
    await choose(await squares())
    await shown('own')
    await open(vi.settings.tabs.about)
    const { resetRun, resetDone } = vi.settings.about
    await click(app, button(resetRun, '.settings-panels'), 'reset this machine')
    await click(app, button(resetRun, '.settings-confirm'), 'yes')
    await app.waitFor(`${hasText(resetDone)} && !${ROOT}.dataset.backdrop`, 'reset')
    assert.deepEqual(await keptPictures(), [])
  })

  it('raised no error on the way', () => {
    const errors = [...logs, ...app.logs].filter((line) => /^\[(error|exception)\]/.test(line))
    assert.deepEqual(errors, [])
    assert.equal(
      [...logs, ...app.logs].filter((line) => line.includes('picture')).length,
      0,
      'no warning about pictures'
    )
  })
})
