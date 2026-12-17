import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { createBackendApi } from '../src/main/backend/api'
import type { BackendClient } from '../src/main/backend/backend-client'
import {
  byPeriod,
  dateOf,
  dateTimeOf,
  readConversations,
  readMessages,
  readTitles,
  withNewestPage,
  withOlderPage,
  withTitles,
  type ConversationPage
} from '../src/renderer/src/utils/conversations'
import type { ConversationMessage, ConversationSummary } from '../src/shared/backend'
import { setLang } from '../src/shared/i18n'

const globals = globalThis as { window?: unknown }

/** 16/12/2026 14:30 on this computer's clock. */
const NOW = new Date(2026, 11, 16, 14, 30).getTime()
const at = (day: number, hour = 9, minute = 0): string =>
  new Date(2026, 11, day, hour, minute).toISOString()

const talk = (id: string, updatedAt = at(16)): ConversationSummary => ({
  id,
  title: `Cuộc ${id}`,
  createdAt: updatedAt,
  updatedAt
})
const said = (id: string): ConversationMessage => ({
  id,
  role: 'user',
  content: id,
  createdAt: at(16)
})
const page = (ids: string, nextCursor: string | null): ConversationPage => ({
  items: [...ids].map((id) => talk(id, id)),
  nextCursor
})
const ids = ({ items }: ConversationPage): string => items.map(({ id }) => id).join('')

afterEach(() => {
  delete globals.window
  setLang('vi')
})

describe('reading a conversation', () => {
  /** A server with these pages of messages, by cursor; '' is the first. */
  function serve(pages: Record<string, unknown>): unknown[] {
    const asked: unknown[] = []
    globals.window = {
      api: {
        listConversationMessages: async (request: { cursor?: string }) => {
          asked.push(request)
          return pages[request.cursor ?? '']
        }
      }
    }
    return asked
  }

  it('goes on to its last page', async () => {
    const asked = serve({
      '': { items: [said('1'), said('2')], nextCursor: 'two' },
      two: { items: [said('3')], nextCursor: 'three' },
      three: { items: [said('4')], nextCursor: null }
    })
    assert.deepEqual(
      (await readMessages('a')).map(({ id }) => id),
      ['1', '2', '3', '4']
    )
    assert.deepEqual(asked, [{ id: 'a' }, { id: 'a', cursor: 'two' }, { id: 'a', cursor: 'three' }])
  })

  it('does not go round in circles', async () => {
    serve({
      '': { items: [said('1')], nextCursor: 'two' },
      two: { items: [said('2')], nextCursor: 'two' }
    })
    await assert.rejects(readMessages('a'), /Unexpected answer/)
  })

  it('takes nothing that is not a page of messages', async () => {
    const bad = [
      undefined,
      [],
      { items: [said('1')] },
      { items: [said('1')], nextCursor: '' },
      { items: 'x', nextCursor: null },
      { items: [{ ...said('1'), role: 'system' }], nextCursor: null },
      { items: [{ ...said('1'), success: 'yes' }], nextCursor: null },
      { items: [{ ...said('1'), pendingActionId: 5 }], nextCursor: null },
      { items: [{ ...said('1'), events: [{ id: 'e' }] }], nextCursor: null }
    ]
    for (const answer of bad) {
      serve({ '': answer })
      await assert.rejects(readMessages('a'), /Unexpected answer/, JSON.stringify(answer))
    }
  })

  it('checks the list of conversations as well', async () => {
    let answer: unknown
    globals.window = { api: { listConversations: async () => answer } }
    // An older server names no conversations, and one that has not been named by a model has null.
    for (const titledAt of [undefined, null, at(16)]) {
      answer = { items: [{ ...talk('a'), titledAt }, talk('b')], nextCursor: null }
      assert.equal(ids(await readConversations()), 'ab')
    }
    for (const bad of [{ id: 'a' }, { ...talk('a'), titledAt: 5 }]) {
      answer = { items: [bad], nextCursor: null }
      await assert.rejects(readConversations(), /Unexpected answer/)
    }
  })

  it('checks the titles that are given to them', async () => {
    const asked: unknown[] = []
    let answer: unknown
    globals.window = {
      api: { nameConversations: async (request: unknown) => (asked.push(request), answer) }
    }
    const request = { ids: ['a'], localModel: 'qwen3.5:4b' as const }
    for (const good of [null, [], [{ id: 'a', title: 'Họp nhóm', titledAt: at(16) }]]) {
      answer = good
      assert.deepEqual(await readTitles(request), good)
    }
    assert.deepEqual(asked, [request, request, request])
    for (const bad of [undefined, {}, [{ id: 'a' }], [{ id: 'a', title: 'x', titledAt: 5 }]]) {
      answer = bad
      await assert.rejects(readTitles(request), /Unexpected answer/)
    }
  })

  it('asks the server for as many messages at once as it gives', async () => {
    const paths: string[] = []
    const client = {
      request: async (_method: string, path: string) => void paths.push(path)
    } as unknown as BackendClient
    const { history } = createBackendApi(client)
    await history.messages('a')
    await history.messages('a', 'x y')
    await history.list()
    await history.list('next')
    assert.deepEqual(paths, [
      '/conversations/a/messages?limit=100',
      '/conversations/a/messages?limit=100&cursor=x+y',
      '/conversations',
      '/conversations?cursor=next'
    ])
  })
})

describe('the list of conversations', () => {
  it('takes the newest page as it is when there is nothing else', () => {
    assert.deepEqual(withNewestPage(null, page('ab', 'b')), page('ab', 'b'))
    assert.deepEqual(withNewestPage(page('abc', null), page('', null)), page('', null))
    assert.deepEqual(withNewestPage(page('abcd', 'd'), page('ab', null)), page('ab', null))
  })

  it('keeps the older ones under a newest page that joins them', () => {
    const known = page('abcdef', 'f')
    // n is new, and pushes c out of the first page of three.
    assert.deepEqual(withNewestPage(known, page('nab', 'b')), page('nabcdef', 'f'))
    // e was used again: it is the same conversation, at another place and time.
    const moved = { items: [talk('e', 'now'), talk('a', 'a'), talk('b', 'b')], nextCursor: 'b' }
    const next = withNewestPage(known, moved)
    assert.equal(ids(next), 'eabcdf')
    assert.equal(next.items[0].updatedAt, 'now')
    // d was deleted.
    assert.equal(ids(withNewestPage(page('abcef', 'f'), page('abc', 'c'))), 'abcef')
  })

  it('starts again when some may be missing in between', () => {
    assert.deepEqual(withNewestPage(page('abc', 'c'), page('xyz', 'z')), page('xyz', 'z'))
  })

  it('adds an older page once, also when one of it has moved up meanwhile', () => {
    assert.deepEqual(withOlderPage(page('ab', 'b'), page('cd', null)), page('abcd', null))
    assert.deepEqual(withOlderPage(page('dab', 'b'), page('cd', 'd')), page('dabc', 'd'))
  })

  it('is grouped by when each was last used, on the clock of this computer', () => {
    const items = [
      talk('now', at(16, 14, 29)),
      talk('midnight', at(16, 0, 0)),
      talk('late yesterday', at(15, 23, 59)),
      talk('two days ago', at(14)),
      talk('a week ago', at(9, 0, 0)),
      talk('longer ago', at(8, 23, 59)),
      talk('unreadable', '?')
    ]
    assert.deepEqual(
      byPeriod(items, NOW).map(({ period, items }) => [period, items.map(({ id }) => id)]),
      [
        ['today', ['now', 'midnight']],
        ['yesterday', ['late yesterday']],
        ['week', ['two days ago', 'a week ago']],
        ['older', ['longer ago', 'unreadable']]
      ]
    )
    assert.deepEqual(byPeriod([], NOW), [])
  })

  it('counts one of a server whose clock is ahead as used today', () => {
    assert.equal(byPeriod([talk('a', at(17))], NOW)[0].period, 'today')
  })

  it('keeps its order when some get other names', () => {
    const known = page('abc', 'c')
    const next = withTitles(known, [
      { id: 'b', title: 'Khám răng', titledAt: at(16) },
      { id: 'gone', title: 'x', titledAt: null }
    ])
    assert.deepEqual(next, {
      items: [
        talk('a', 'a'),
        { ...talk('b', 'b'), title: 'Khám răng', titledAt: at(16) },
        talk('c', 'c')
      ],
      nextCursor: 'c'
    })
    assert.deepEqual(known, page('abc', 'c'), 'the one before is not touched')
  })

  it('says on which day each began, the way the language writes it', () => {
    const morning = new Date(2026, 0, 5, 9, 5).toISOString()
    const read = (): string[] => [
      dateOf(morning),
      dateTimeOf(morning),
      dateOf('?'),
      dateTimeOf('?')
    ]
    assert.deepEqual(read(), ['05/01/2026', '09:05 05/01/2026', '', ''])
    setLang('en')
    assert.deepEqual(read(), ['05/01/2026', '05/01/2026, 09:05', '', ''])
    setLang('zh')
    assert.deepEqual(read(), ['2026/01/05', '2026/01/05 09:05', '', ''])
  })
})
