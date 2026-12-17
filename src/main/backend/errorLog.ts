import { parseIpcError } from '../../shared/errors'
import type { FeedbackDetails } from '../../shared/feedback'

type LoggedError = FeedbackDetails['errors'][number]
type Handler = (arg?: unknown) => Promise<unknown>

/** The server takes no more. */
const MAX_ERRORS = 10
const CODE = /^\w{1,60}$/

/** The code of a failure that a handler reports in its answer: `{error: {code}}` or `{error: code}`. */
function reportedCode(answer: unknown): unknown {
  const { error } = (answer ?? {}) as { error?: unknown }
  return error && typeof error === 'object' ? (error as { code?: unknown }).code : error
}

export interface ErrorLog {
  /** The newest first. */
  entries(): LoggedError[]
  /** The same handlers; what goes wrong in them is remembered from now on. */
  watch<T extends object>(handlers: T): T
}

/**
 * What went wrong last, for a problem report. Only codes are kept: the message of an error may quote the user. One that
 * comes again and again (every call while the server is away) counts once, with its latest time.
 */
export function createErrorLog(now: () => number): ErrorLog {
  let errors: LoggedError[] = []

  function add(action: string, reported: unknown): void {
    const code = typeof reported === 'string' && CODE.test(reported) ? reported : 'CLIENT_ERROR'
    const others = errors.filter((error) => error.action !== action || error.code !== code)
    errors = [{ at: new Date(now()).toISOString(), action, code }, ...others].slice(0, MAX_ERRORS)
  }

  const watched =
    (action: string, handler: Handler): Handler =>
    async (arg) => {
      try {
        const answer = await handler(arg)
        const code = reportedCode(answer)
        if (code !== undefined && code !== null) add(action, code)
        return answer
      } catch (error) {
        add(action, parseIpcError(error).code)
        throw error
      }
    }

  return {
    entries: () => errors,
    watch: <T extends object>(handlers: T) =>
      Object.fromEntries(
        Object.entries(handlers).map(([action, handler]) => [action, watched(action, handler)])
      ) as T
  }
}
