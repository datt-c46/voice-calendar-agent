import { app, shell, BrowserWindow, nativeTheme, screen, session } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/calendar.png?asset'

import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { createBackendApi } from './backend/api'
import { BackendClient } from './backend/backend-client'
import { resolveBackendConfig } from './backend/config'
import { ElectronSessionStore } from './backend/electron-session-store'
import { createIpcHandlers } from './backend/handlers'
import { signInWithGoogle } from './backend/login'
import { text } from '../shared/i18n'
import { createDesktop, MIN_WINDOW } from './desktop'
import { loadEnvConfig } from './envConfig'
import { registerBackendIpc } from './ipc/backendIpc'
import { createHardwareProbe, fixedHardware, ollamaModelDirs } from './llm/hardware'
import { createLocalLlm, ollamaUrl } from './llm/localLlm'
import { createOllamaRuntime } from './llm/ollamaRuntime'
import { isOwnPage } from './ownPage'
import { keywordTokens } from './speech/keywords'
import { createLocalSpeech } from './speech/localSpeech'
import { SherpaKeywordSpotter } from './speech/sherpaKeywordSpotter'
import { SherpaRecognizer } from './speech/sherpaRecognizer'

// VOICE_BACKEND_URL / VOICE_BACKEND_DEV_EMAIL from the environment or .env (no other key is read).
loadEnvConfig()
const backendConfig = resolveBackendConfig(process.env)
if (backendConfig.warning) console.warn(`[config] ${backendConfig.warning}`)

// Allow instant audio playback without user gesture requirement
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

/** What the window shows: the page of electron-vite's development server, otherwise the built one. */
const devServer = is.dev ? process.env['ELECTRON_RENDERER_URL'] : undefined
const builtPage = join(__dirname, '../renderer/index.html')
const ownPage = devServer || pathToFileURL(builtPage).href
/** Notifications of the events, and the buttons that copy an answer. */
const OWN_PAGE_PERMISSIONS: ReadonlySet<string> = new Set([
  'notifications',
  'clipboard-sanitized-write'
])

/** Opens only web links in the system browser (never file:, custom protocols, …). */
function openWebUrl(url: string): void {
  try {
    const { protocol } = new URL(url)
    if (protocol === 'https:' || protocol === 'http:') void shell.openExternal(url)
  } catch {
    // not a URL: ignore
  }
}

function createWindow(): void {
  // Wide enough for the conversations, the chat and the calendar side by side, as far as the screen is.
  const { workAreaSize } = screen.getPrimaryDisplay()
  const mainWindow = new BrowserWindow({
    width: Math.min(1280, workAreaSize.width),
    height: Math.min(800, workAreaSize.height),
    minWidth: MIN_WINDOW.width,
    minHeight: MIN_WINDOW.height,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0e2222' : '#f2fbf9',
    show: false,
    autoHideMenuBar: true,
    title: text().app.name,
    // Use the branded calendar asset for the native window icon on every desktop platform.
    // Windows otherwise falls back to the packaged executable/default Electron icon.
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      // Keep waiting for the wake phrase, and showing notifications on time, while the window is minimized or covered.
      backgroundThrottling: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    openWebUrl(details.url)
    return { action: 'deny' }
  })

  // The window only ever shows the bundled renderer: send any other navigation to the system browser.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url === mainWindow.webContents.getURL()) return
    event.preventDefault()
    openWebUrl(url)
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (devServer) {
    mainWindow.loadURL(devServer)
  } else {
    mainWindow.loadFile(builtPage)
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(async () => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.datt-c46.voice-calendar-agent') // `appId` in electron-builder.yml

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // The microphone (no camera), and what the app's own page needs: nothing else is allowed.
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback, details) => {
      if (permission === 'media') {
        const mediaTypes = (details as { mediaTypes?: string[] }).mediaTypes
        // Allow audio/microphone specifically; deny video or unspecified media
        if (!mediaTypes || mediaTypes.every((type) => type === 'audio')) {
          callback(true)
          return
        }
      }
      callback(OWN_PAGE_PERMISSIONS.has(permission) && isOwnPage(details.requestingUrl, ownPage))
    }
  )

  session.defaultSession.setPermissionCheckHandler((_webContents, permission, origin, details) => {
    if (permission === 'media') {
      if (!details.mediaType || details.mediaType === 'audio') {
        return true
      }
    }
    return (
      OWN_PAGE_PERMISSIONS.has(permission) && isOwnPage(details.requestingUrl || origin, ownPage)
    )
  })

  // voice-backend session (tokens stay in the main process, encrypted with safeStorage)
  const userData = app.getPath('userData')
  const client = new BackendClient({
    apiUrl: backendConfig.apiUrl,
    store: new ElectronSessionStore(join(userData, 'backend-session.bin'))
  })
  await client.init()
  // Google tokens of the pre-backend app version are no longer used: delete them.
  await fs.rm(join(userData, 'auth_tokens.bin'), { force: true }).catch(() => undefined)

  // Packaged: resources are unpacked next to app.asar (native code cannot read inside it).
  const modelDir = (name: string): string =>
    join(app.getAppPath(), 'resources', name).replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked')
  const keywordModel = modelDir('kws-en-zh')

  // Ollama of the app's own, on a computer that has none: started now if it was downloaded before.
  const ollamaDir = join(userData, 'ollama')
  const ollamaRuntime = createOllamaRuntime({
    dir: ollamaDir,
    url: ollamaUrl(process.env),
    // A mirror, or a test that must never download the real one.
    downloadUrl: process.env['VOICE_CALENDAR_OLLAMA_DOWNLOAD_URL'] || undefined,
    log: (message, error) => console.warn(message, error ?? '')
  })
  if (ollamaRuntime.installed()) void ollamaRuntime.start()
  app.on('will-quit', () => ollamaRuntime.stop())
  const localLlm = createLocalLlm({
    url: ollamaUrl(process.env),
    runtime: ollamaRuntime,
    log: (message, error) => console.warn(message, error ?? '')
  })

  // What this computer has for those models, read when first asked; a test may fix the answer.
  const hardware = createHardwareProbe({
    fixed: fixedHardware(process.env, (message) => console.warn(message)),
    // Where the app's own Ollama keeps them (ollamaRuntime.ts).
    modelsDir: join(ollamaDir, 'models'),
    otherModelsDirs: ollamaModelDirs(process.env, homedir(), process.platform),
    gpuInfo: () => app.getGPUInfo('basic'),
    // Not while the app's own Ollama is on the disk: asking would start it, and nothing is fetched anyway.
    mustDownloadOllama: async () =>
      !ollamaRuntime.installed() &&
      (await localLlm.status()).some(({ runtimeBytes }) => runtimeBytes !== undefined),
    log: (message, error) => console.warn(message, error ?? '')
  })

  registerBackendIpc(
    createIpcHandlers({
      client,
      api: createBackendApi(client),
      config: backendConfig,
      desktop: createDesktop(),
      localSpeech: createLocalSpeech({
        vietnamese: new SherpaRecognizer(modelDir('stt-vi')),
        spotter: new SherpaKeywordSpotter(keywordModel),
        keywordTokens: keywordTokens(keywordModel)
      }),
      localLlm,
      hardware,
      signInWithGoogle: (signal) =>
        signInWithGoogle({ client, openExternal: (url) => shell.openExternal(url), signal }),
      log: (message, error) => console.warn(message, error ?? '')
    }),
    client
  )

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
