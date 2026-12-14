import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { describeError, parseIpcError } from '../src/shared/errors'
import { canReuseStream } from '../src/renderer/src/hooks/useMicrophone'
import {
  sessionEndedNotice,
  settlePendingActions,
  type PendingActionMessage
} from '../src/renderer/src/utils/chatState'
import { stateAfterPlayback } from '../src/renderer/src/utils/voiceState'

type Msg = PendingActionMessage & { id: string }

const thread = (): Msg[] => [
  { id: 'u1' },
  { id: 'a1', pendingActionId: 'A' },
  { id: 'a2', pendingActionId: 'B' },
  { id: 'a3', pendingActionId: 'C', actionResolved: true }
]
const open = (messages: Msg[]): string[] =>
  messages.filter((m) => m.pendingActionId && !m.actionResolved).map((m) => m.pendingActionId!)

describe('settlePendingActions', () => {
  it('a new question hides every earlier Xác nhận/Hủy button (the backend expired them)', () => {
    const settled = settlePendingActions(thread(), { intent: 'DELETE_EVENT', opensQuestion: true })
    assert.deepEqual(open(settled), [])
  })

  it('a "which event?" question also expires the earlier pending actions', () => {
    const settled = settlePendingActions(thread(), { intent: 'UPDATE_EVENT', opensQuestion: true })
    assert.deepEqual(open(settled), [])
  })

  it('a click settles only the clicked action, even when the answer says it had expired', () => {
    const settled = settlePendingActions(thread(), {
      intent: 'CONFIRM_ACTION',
      opensQuestion: false,
      resolvedActionId: 'A'
    })
    assert.deepEqual(open(settled), ['B'])
  })

  it('a typed or spoken yes/no settles every pending action', () => {
    for (const intent of ['CONFIRM_ACTION', 'REJECT_ACTION']) {
      assert.deepEqual(open(settlePendingActions(thread(), { intent, opensQuestion: false })), [])
    }
  })

  it('an ERROR answer to a click keeps the buttons so the user can retry', () => {
    const settled = settlePendingActions(thread(), {
      intent: 'ERROR',
      opensQuestion: false,
      resolvedActionId: 'A'
    })
    assert.deepEqual(open(settled), ['A', 'B'])
  })

  it('an ordinary answer keeps the pending actions open and the messages unchanged', () => {
    const before = thread()
    const settled = settlePendingActions(before, { intent: 'LIST_EVENTS', opensQuestion: false })
    assert.deepEqual(open(settled), ['A', 'B'])
    settled.forEach((m, i) => assert.equal(m, before[i]))
  })
})

describe('sessionEndedNotice', () => {
  it('explains a session that ended without the user signing out', () => {
    assert.equal(sessionEndedNotice('a@example.com', false, false), describeError('UNAUTHORIZED'))
  })

  it('stays silent for the user’s own sign-out, the first load and an account switch', () => {
    assert.equal(sessionEndedNotice('a@example.com', false, true), undefined)
    assert.equal(sessionEndedNotice(null, false, false), undefined)
    assert.equal(sessionEndedNotice('a@example.com', true, false), undefined)
  })
})

describe('canReuseStream', () => {
  const live = [{ readyState: 'live' }]
  const ended = [{ readyState: 'ended' }]

  it('reuses a live stream while capturing', () => {
    assert.equal(canReuseStream('listening', live), true)
  })

  it('asks for a new stream once its tracks were stopped (e.g. by the VAD)', () => {
    assert.equal(canReuseStream('listening', ended), false)
    assert.equal(canReuseStream('listening', []), false)
    assert.equal(canReuseStream('listening', null), false)
  })

  it('never reuses after stop or an error', () => {
    for (const status of ['idle', 'stopped', 'error'] as const) {
      assert.equal(canReuseStream(status, live), false, status)
    }
  })
})

describe('backend error codes shown to the user', () => {
  it('are in Vietnamese for INTERNAL_ERROR, FORBIDDEN and CONFLICT', () => {
    for (const code of ['INTERNAL_ERROR', 'FORBIDDEN', 'CONFLICT']) {
      const { code: parsed, message } = parseIpcError(
        new Error(
          `Error invoking remote method 'agent:execute': Error: ${code}: Internal server error`
        )
      )
      assert.equal(parsed, code)
      assert.equal(message, describeError(code))
      assert.doesNotMatch(message, /server|Forbidden|Conflict/i, code)
    }
  })
})

describe('stateAfterPlayback', () => {
  it('returns to the finished-turn state while the microphone is on', () => {
    assert.equal(stateAfterPlayback(true), 'success')
  })

  it('goes idle after "Nghe lại" with the microphone off (never looks like listening)', () => {
    assert.equal(stateAfterPlayback(false), 'idle')
  })
})
