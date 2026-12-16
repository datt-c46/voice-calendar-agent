import { useCallback, useEffect, useRef, useState } from 'react'
import type { ConversationSummary, ConversationTitle } from '../../../shared/backend'
import { parseIpcError } from '../../../shared/errors'
import {
  readConversations,
  withNewestPage,
  withOlderPage,
  withTitles,
  type ConversationPage
} from '../utils/conversations'

export interface ConversationFeed {
  /** The last used one first; null until the server answered for the first time. */
  items: ConversationSummary[] | null
  hasMore: boolean
  loadingMore: boolean
  /** There is nothing to show, or no more of it, because the server could not be asked. */
  failed: boolean
  /** Reads the newest ones again. */
  refresh: () => Promise<void>
  /** Reads older ones, or the first ones when that failed. */
  loadMore: () => Promise<void>
  /** Deletes a conversation for good; throws when that failed. */
  remove: (id: string) => Promise<void>
  /** Takes away one that the server no longer has. */
  forget: (id: string) => void
  /** Shows the titles that the server has given to some. */
  rename: (titles: ConversationTitle[]) => void
}

/** The conversations of `account` (null: signed out). What is answered for another account is dropped. */
export function useConversations(account: string | null): ConversationFeed {
  const [known, setKnown] = useState<{ account: string; page: ConversationPage } | null>(null)
  const [failure, setFailure] = useState<{ account: string; older: boolean } | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  /** Only the latest reading of the newest page counts. */
  const latest = useRef(0)
  const page = account !== null && known?.account === account ? known.page : null

  const change = useCallback(
    (next: (page: ConversationPage | null) => ConversationPage | null): void =>
      setKnown((prev) => {
        if (account === null) return prev
        const changed = next(prev?.account === account ? prev.page : null)
        return changed ? { account, page: changed } : prev
      }),
    [account]
  )

  const refresh = useCallback(async (): Promise<void> => {
    const request = ++latest.current
    if (account === null) return
    try {
      const newest = await readConversations()
      if (request !== latest.current) return
      change((prev) => withNewestPage(prev, newest))
      setFailure(null)
    } catch (err) {
      if (request !== latest.current) return
      console.warn('Failed to load the conversations:', parseIpcError(err).message)
      setFailure({ account, older: false })
    }
  }, [account, change])

  useEffect(() => {
    async function start(): Promise<void> {
      await refresh()
    }
    void start()
  }, [refresh])

  const forget = useCallback(
    (id: string): void => {
      change((prev) => prev && { ...prev, items: prev.items.filter((item) => item.id !== id) })
      void refresh() // a list that is on its way may still have it, and does not count any more
    },
    [change, refresh]
  )

  const rename = useCallback(
    (titles: ConversationTitle[]): void => change((prev) => prev && withTitles(prev, titles)),
    [change]
  )

  async function loadMore(): Promise<void> {
    if (account === null || loadingMore) return
    setLoadingMore(true)
    setFailure(null)
    try {
      if (page?.nextCursor) {
        const older = await readConversations(page.nextCursor)
        change((prev) => prev && withOlderPage(prev, older))
      } else await refresh()
    } catch (err) {
      console.warn('Failed to load older conversations:', parseIpcError(err).message)
      setFailure({ account, older: true })
    } finally {
      setLoadingMore(false)
    }
  }

  async function remove(id: string): Promise<void> {
    try {
      await window.api.deleteConversation(id)
    } catch (err) {
      if (parseIpcError(err).code !== 'NOT_FOUND') throw err
    }
    forget(id)
  }

  return {
    items: page?.items ?? null,
    hasMore: page !== null && page.nextCursor !== null,
    loadingMore,
    // With a list on screen a failed refresh is not worth a word: the next one brings it up to date.
    failed: failure !== null && failure.account === account && (failure.older || page === null),
    refresh,
    loadMore,
    remove,
    forget,
    rename
  }
}
