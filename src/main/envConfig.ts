import { app } from 'electron'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'

/** Only the app's own settings are read from `.env`; any other key (e.g. old Google/Gemini secrets) is ignored. */
const ALLOWED_KEY = /^VOICE_BACKEND_[A-Z_]+$/

/** Parses `KEY=value` lines (optional quotes, `#` comments). */
export function parseEnvFile(content: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx <= 0) continue
    const key = trimmed.slice(0, eqIdx).trim()
    let val = trimmed.slice(eqIdx + 1).trim()
    if (
      val.length >= 2 &&
      ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))
    ) {
      val = val.slice(1, -1)
    }
    if (ALLOWED_KEY.test(key) && val) result[key] = val
  }
  return result
}

/** The `.env` files of the app, the one that counts most first. An installed app has no project folder. */
function envFiles(): string[] {
  const ofUser = join(app.getPath('userData'), '.env')
  if (app.isPackaged) return [ofUser]
  return [
    join(process.cwd(), '.env'),
    join(__dirname, '../../.env'),
    join(__dirname, '../.env'),
    join(app.getAppPath(), '.env'),
    ofUser
  ]
}

/** Loads VOICE_BACKEND_*: what is in the environment wins, then the first file that has the key. */
export function loadEnvConfig(files = envFiles(), env: NodeJS.ProcessEnv = process.env): void {
  for (const file of files) {
    if (!existsSync(file)) continue
    try {
      for (const [key, value] of Object.entries(parseEnvFile(readFileSync(file, 'utf-8'))))
        env[key] ||= value
    } catch {
      // Unreadable .env: keep the defaults.
    }
  }
}
