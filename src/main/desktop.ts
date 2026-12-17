import { promises as fs } from 'node:fs'
import { app, BrowserWindow, dialog, globalShortcut, screen } from 'electron'
import { SHORTCUT_EVENT, type WindowSettings, type WindowSettingsResult } from '../shared/ipc'
import type { Desktop } from './backend/handlers'

/** The window may not get smaller than this at the normal text size; larger text needs more room. */
export const MIN_WINDOW = { width: 360, height: 560 }

const mainWindow = (): BrowserWindow | undefined =>
  BrowserWindow.getAllWindows().find((window) => !window.isDestroyed())

function showWindow(): void {
  const window = mainWindow()
  if (window?.isMinimized()) window.restore()
  window?.show()
}

/** Wayland lets no application keep itself on top or grab keys of the whole system. */
const onWayland = (): boolean =>
  process.platform === 'linux' && process.env['XDG_SESSION_TYPE'] === 'wayland'

function setTextSize(window: BrowserWindow, percent: number): void {
  const zoom = percent / 100
  const { workAreaSize } = screen.getDisplayMatching(window.getBounds())
  const minWidth = Math.min(Math.round(MIN_WINDOW.width * zoom), workAreaSize.width)
  const minHeight = Math.min(Math.round(MIN_WINDOW.height * zoom), workAreaSize.height)
  window.setMinimumSize(minWidth, minHeight)
  const [width, height] = window.getSize()
  if (width < minWidth || height < minHeight)
    window.setSize(Math.max(width, minWidth), Math.max(height, minHeight))
  window.webContents.setZoomFactor(zoom)
}

let activeShortcut: WindowSettings['shortcut'] = null

/** Frees the previous shortcut first; false when another application holds the new one. */
function setShortcut(shortcut: WindowSettings['shortcut']): boolean {
  if (activeShortcut === shortcut) return shortcut !== null
  if (activeShortcut) globalShortcut.unregister(activeShortcut)
  activeShortcut = null
  if (!shortcut) return false
  const registered = globalShortcut.register(shortcut, () => {
    showWindow()
    mainWindow()?.webContents.send(SHORTCUT_EVENT)
  })
  if (registered) activeShortcut = shortcut
  return registered
}

/** The parts of the settings that only Electron's main process can carry out. */
export function createDesktop(): Desktop {
  app.on('will-quit', () => globalShortcut.unregisterAll())

  return {
    info: { version: app.getVersion(), windowControls: !onWayland() },
    system: `${process.platform} ${process.getSystemVersion()} ${process.arch}`,

    applyWindowSettings({ textSize, alwaysOnTop, shortcut }): WindowSettingsResult {
      const window = mainWindow()
      if (window) {
        setTextSize(window, textSize)
        if (window.isAlwaysOnTop() !== alwaysOnTop) window.setAlwaysOnTop(alwaysOnTop)
      }
      return { shortcutActive: setShortcut(onWayland() ? null : shortcut) }
    },

    showWindow,

    async saveFile(suggestedName, content): Promise<boolean> {
      const options = {
        defaultPath: suggestedName,
        filters: [{ name: 'JSON', extensions: ['json'] }]
      }
      const window = mainWindow()
      const { canceled, filePath } = window
        ? await dialog.showSaveDialog(window, options)
        : await dialog.showSaveDialog(options)
      if (canceled || !filePath) return false
      await fs.writeFile(filePath, content, 'utf8')
      return true
    }
  }
}
