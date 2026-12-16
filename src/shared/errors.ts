/**
 * Error codes crossing the IPC boundary. `ipcMain.handle` only keeps an Error's `message`, so main throws
 * `Error("<CODE>: <message>")` and the renderer recovers the code with `parseIpcError`.
 */
import { text } from './i18n'

export function describeError(code: string | undefined, fallback?: string): string {
  const { errors, unknownError, errorWithCode } = text()
  if (code && Object.hasOwn(errors, code)) return errors[code as keyof typeof errors]
  return fallback || (code ? errorWithCode(code) : unknownError)
}

const IPC_PREFIX = /^Error invoking remote method '[^']*': (?:Error: )?/

/** `Error invoking remote method 'x': Error: RATE_LIMITED: Too many requests` → `{ code: 'RATE_LIMITED', … }`. */
export function parseIpcError(error: unknown): { code: string | undefined; message: string } {
  const raw = (error instanceof Error ? error.message : String(error)).replace(IPC_PREFIX, '')
  const match = /^([A-Za-z_]{3,}): ([\s\S]*)$/.exec(raw)
  if (match && (Object.hasOwn(text().errors, match[1]) || /^[A-Z][A-Z_]+$/.test(match[1]))) {
    return { code: match[1], message: describeError(match[1], match[2]) }
  }
  return { code: undefined, message: raw || text().unknownError }
}
