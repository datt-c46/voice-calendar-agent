import type { ConversationSummary, ConversationTitle } from '../../../shared/backend'
import { parseIpcError } from '../../../shared/errors'
import { MAX_TITLES_AT_ONCE } from '../../../shared/ipc'

/** What names the conversations: the model on this computer, an online one, or without a model the rules of the server. */
export type TitleMaker = 'device' | 'online' | 'rules'

/** A small model mixes the conversations up when it gets several. */
const AT_ONCE: Readonly<Record<TitleMaker, number>> = {
  device: 1,
  online: MAX_TITLES_AT_ONCE,
  rules: MAX_TITLES_AT_ONCE
}
/** A title keeps this computer busy for some seconds: it rests this long before each, and after each command. */
const PAUSE_MS = 10_000

export interface TitlerState {
  /** The known conversations, in the order in which they are to be named. */
  items: readonly ConversationSummary[]
  /** The one on screen. */
  current: string | undefined
  maker: TitleMaker
  /** A command is being worked on. */
  busy: boolean
}

export interface TitlerDeps {
  /** The titles from now on; null: the model on this computer was needed for something else. */
  ask(ids: string[], maker: TitleMaker): Promise<ConversationTitle[] | null>
  onTitles(titles: ConversationTitle[]): void
  pauseMs?: number
}

export interface Titler {
  /** To be told whenever something in it changes. */
  update(state: TitlerState): void
  stop(): void
}

/**
 * No model has named it yet, or more was said since. The one on screen keeps the title a model gave it until it is left:
 * one that changed with every sentence would be hard to find again.
 */
export function needsTitle(
  { id, titledAt, updatedAt }: ConversationSummary,
  { current, maker }: Pick<TitlerState, 'current' | 'maker'>
): boolean {
  if (titledAt === undefined) return false // this server names none
  if (titledAt === null) return true
  return maker !== 'rules' && id !== current && Date.parse(titledAt) < Date.parse(updatedAt)
}

/**
 * Has the conversations named one request after the other, in the background. Each is asked about once as it is, also
 * when that failed: it gets its next chance when more is said in it, with another model, or when the app starts again.
 */
export function createTitler({ ask, onTitles, pauseMs = PAUSE_MS }: TitlerDeps): Titler {
  let state: TitlerState | null = null
  let asking = false
  let pause: ReturnType<typeof setTimeout> | undefined
  const asked = new Set<string>()

  function endPause(): void {
    clearTimeout(pause)
    pause = undefined
  }

  function proceed(): void {
    if (state?.maker === 'device' && !state.busy) {
      pause ??= setTimeout(() => {
        pause = undefined
        void nameNext()
      }, pauseMs)
    } else endPause()
    if (state && state.maker !== 'device') void nameNext()
  }

  async function nameNext(): Promise<void> {
    if (asking || !state) return
    const { items, current, maker } = state
    const keyOf = ({ id, updatedAt }: ConversationSummary): string => `${maker} ${id} ${updatedAt}`
    const next = items
      .filter((item) => needsTitle(item, { current, maker }) && !asked.has(keyOf(item)))
      .slice(0, AT_ONCE[maker])
    if (next.length === 0) return
    asking = true
    next.forEach((item) => asked.add(keyOf(item)))
    try {
      const ids = next.map(({ id }) => id)
      const titles = await ask(ids, maker)
      if (titles && state) onTitles(titles)
      if (!titles && maker === 'device') next.forEach((item) => asked.delete(keyOf(item)))
    } catch (err) {
      console.warn('Failed to name conversations:', parseIpcError(err).message)
    } finally {
      asking = false
    }
    proceed()
  }

  return {
    update(next) {
      state = next
      proceed()
    },
    stop() {
      state = null
      endPause()
    }
  }
}
