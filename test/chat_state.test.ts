import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { describeError, parseIpcError } from '../src/shared/errors'
import { canReuseStream } from '../src/renderer/src/hooks/useMicrophone'
import {
  pendingIntent,
  restoredThread,
  sessionEndedNotice,
  settlePendingActions,
  withAnswer,
  withChangedEvents,
  type PendingActionMessage,
  type ThreadAnswer
} from '../src/renderer/src/utils/chatState'
import { stateAfterPlayback, talkLevel } from '../src/renderer/src/utils/voiceState'
import type { CalendarEventDTO, ConversationMessage } from '../src/shared/backend'

type Msg = PendingActionMessage & { id: string }

const thread = (): Msg[] => [
  { id: 'u1' },
  { id: 'a1', pendingActionId: 'A' },
  { id: 'a2', pendingActionId: 'B' },
  { id: 'a3', pendingActionId: 'C', actionResolved: true }
]
const open = (messages: Msg[]): string[] =>
  messages.filter((m) => m.pendingActionId && !m.actionResolved).map((m) => m.pendingActionId!)

describe('pendingIntent', () => {
  const asked = [
    { intent: 'CHAT' },
    { intent: 'DELETE_EVENT', pendingActionId: 'A' },
    { intent: 'UPDATE_EVENT', pendingActionId: 'B' },
    { intent: 'CREATE_EVENT', pendingActionId: 'C', actionResolved: true }
  ]

  it('is the question whose button was clicked', () => {
    assert.equal(pendingIntent(asked, 'A'), 'DELETE_EVENT')
    assert.equal(pendingIntent(asked, 'gone'), undefined)
  })

  it('is the latest question still waiting after a typed or spoken yes', () => {
    assert.equal(pendingIntent(asked), 'UPDATE_EVENT')
    assert.equal(pendingIntent(asked.slice(0, 1)), undefined)
  })
})

const lunch: CalendarEventDTO = {
  id: 'lunch',
  summary: 'Ăn trưa',
  start: { dateTime: '2026-12-17T12:00:00+07:00', timeZone: 'Asia/Bangkok' },
  end: { dateTime: '2026-12-17T13:00:00+07:00', timeZone: 'Asia/Bangkok' },
  allDay: false,
  status: 'confirmed',
  provider: 'local'
}

describe('withAnswer', () => {
  const answer = (patch: Partial<ThreadAnswer>): ThreadAnswer => ({
    id: 'next',
    text: 'Xong.',
    timestamp: '14:30',
    intent: 'CHAT',
    success: true,
    ...patch
  })

  it('shows the events of an answer as cards in place of their lines', () => {
    const text = 'Đã tạo lịch:\n• Ăn trưa (12:00 - 13:00, Thứ Năm 17/12/2026)\nNhắc trước 30 phút.'
    const [message] = withAnswer([], answer({ intent: 'CREATE_EVENT', text, events: [lunch] }))
    assert.equal(message.kind, 'created')
    assert.deepEqual(message.events, [lunch])
    assert.deepEqual(message.aroundCards, { before: 'Đã tạo lịch:', after: 'Nhắc trước 30 phút.' })
  })

  it('asks with buttons, and takes those of earlier questions away', () => {
    const first = withAnswer([], answer({ id: 'q1', intent: 'DELETE_EVENT', pendingActionId: 'A' }))
    assert.equal(first[0].kind, 'question')
    const choices = [{ id: 'c1', kind: 'event' as const, label: 'Ăn trưa' }]
    const [old, question] = withAnswer(
      first,
      answer({ id: 'q2', intent: 'UPDATE_EVENT', success: false, choices })
    )
    assert.equal(old.actionResolved, true)
    assert.equal(question.kind, 'question')
    assert.deepEqual(question.choices, choices)
    assert.equal(question.choiceMode, 'single')
  })

  it('says what was confirmed', () => {
    const asked = withAnswer([], answer({ intent: 'DELETE_EVENT', pendingActionId: 'A' }))
    for (const resolvedActionId of ['A', undefined]) {
      const done = withAnswer(asked, answer({ intent: 'CONFIRM_ACTION', resolvedActionId }))
      assert.equal(done[0].actionResolved, true)
      assert.equal(done[1].confirmed, 'DELETE_EVENT')
      assert.equal(done[1].kind, 'deleted')
    }
  })

  it('says which language model was asked, when one was', () => {
    const model = { name: 'Qwen3.5 4B', onDevice: true }
    const [asked, not] = [answer({ model }), answer({})].flatMap((one) => withAnswer([], one))
    assert.deepEqual(asked.model, model)
    assert.equal('model' in not, false)
  })

  it('has no buttons for an empty list of choices', () => {
    const [message] = withAnswer([], answer({ choices: [] }))
    assert.equal(message.kind, 'chat')
    assert.equal('choices' in message, false)
  })
})

describe('restoredThread', () => {
  const now = new Date(2026, 11, 16, 14, 30).getTime()
  const minutesAgo = (minutes: number): string => new Date(now - minutes * 60_000).toISOString()
  const user = (content: string, minutes: number): ConversationMessage => ({
    id: `u${minutes}`,
    role: 'user',
    content,
    createdAt: minutesAgo(minutes)
  })
  const reply = (patch: Partial<ConversationMessage>, minutes: number): ConversationMessage => ({
    id: `a${minutes}`,
    role: 'assistant',
    content: 'Xong.',
    intent: 'CHAT',
    success: true,
    createdAt: minutesAgo(minutes),
    ...patch
  })

  it('still says which language model gave an answer', () => {
    const model = { name: 'gemini-x', onDevice: false }
    const [first, second] = restoredThread([reply({ model }, 3), reply({}, 2)], now)
    assert.deepEqual(first.model, model)
    assert.equal(second.model, undefined)
  })

  it('shows the messages as the chat did', () => {
    const [question, list, chat] = restoredThread(
      [
        user('Ngày mai tôi có lịch gì?', 3),
        reply(
          {
            intent: 'LIST_EVENTS',
            content: 'Bạn có 1 lịch:\n• Ăn trưa (12:00 - 13:00, Thứ Năm 17/12/2026)',
            events: [lunch]
          },
          2
        ),
        reply({ content: 'Không có gì.' }, 1)
      ],
      now
    )
    assert.deepEqual(question, {
      id: 'u3',
      sender: 'user',
      text: 'Ngày mai tôi có lịch gì?',
      timestamp: '14:27'
    })
    assert.equal(list.kind, 'list')
    assert.equal(list.intent, 'LIST_EVENTS')
    assert.deepEqual(list.events, [lunch])
    assert.deepEqual(list.aroundCards, { before: 'Bạn có 1 lịch:', after: '' })
    assert.equal(chat.kind, 'chat')
  })

  it('gives the date of a message that was not sent today', () => {
    const times = restoredThread([user('a', 15 * 60), user('b', 14 * 60)], now)
    assert.deepEqual(
      times.map((m) => m.timestamp),
      ['23:30 • 15/12/2026', '00:30']
    )
  })

  it('has the buttons of a question only while it can be confirmed', () => {
    const asks = (minutes: number): PendingActionMessage[] =>
      restoredThread([reply({ intent: 'DELETE_EVENT', pendingActionId: 'A' }, minutes)], now)
    assert.deepEqual(open(asks(4) as Msg[]), ['A'])
    assert.deepEqual(open(asks(6) as Msg[]), [])
  })

  it('does not take what a decision settled for a new question', () => {
    const settled = [
      ['CONFIRM_ACTION', 'updated', 'UPDATE_EVENT'],
      ['REJECT_ACTION', 'cancelled', undefined]
    ] as const
    for (const [intent, kind, confirmed] of settled) {
      const [asked, , decision] = restoredThread(
        [
          reply({ intent: 'UPDATE_EVENT', pendingActionId: 'A' }, 3),
          user('có', 2),
          reply({ intent, pendingActionId: 'A', events: [lunch] }, 1)
        ],
        now
      )
      assert.equal(asked.actionResolved, true)
      assert.equal(decision.pendingActionId, undefined)
      assert.equal(decision.kind, kind)
      assert.equal(decision.confirmed, confirmed)
    }
  })

  it('names the events of a "which event?" question once: its buttons are gone', () => {
    const content = 'Có 2 lịch có thể phù hợp:\n1. Ăn trưa\n2. Ăn trưa\nBạn nói "số 1" nhé.'
    const [question] = restoredThread(
      [reply({ intent: 'DELETE_EVENT', success: false, content, events: [lunch, lunch] }, 1)],
      now
    )
    assert.equal(question.kind, 'question')
    assert.equal(question.text, content)
    assert.equal(question.events, undefined)
    // A numbered list in any other answer is not a question.
    const [plan] = restoredThread([reply({ content: 'Kế hoạch:\n1. Học\n2. Nghỉ' }, 1)], now)
    assert.equal(plan.kind, 'chat')
  })

  it('reads a message without details, as an older server stores it', () => {
    const [message] = restoredThread(
      [{ id: 'm', role: 'assistant', content: 'Chào bạn.', createdAt: minutesAgo(1) }],
      now
    )
    assert.equal(message.kind, 'chat')
  })
})

describe('withChangedEvents', () => {
  it('changes the event in every message that shows it and leaves the others alone', () => {
    const messages = [
      {
        id: 'm1',
        events: [
          { id: 'a', title: 'old' },
          { id: 'b', title: 'b' }
        ]
      },
      { id: 'm2' },
      { id: 'm3', events: [{ id: 'a', title: 'old' }] },
      { id: 'm4', events: [{ id: 'b', title: 'b' }] }
    ]
    const next = withChangedEvents(messages, (event) =>
      event.id === 'a' ? { id: 'series', title: 'new' } : event
    )
    assert.deepEqual(
      next.map((m) => m.events?.map((event) => event.title)),
      [['new', 'b'], undefined, ['new'], ['b']]
    )
    assert.equal(next[1], messages[1])
    assert.equal(next[3], messages[3])
    assert.equal(messages[0].events?.[0].title, 'old')
  })
})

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

describe('talkLevel', () => {
  const nobody = { isAssistantSpeaking: false, isSpeechDetected: false, audioLevel: 0 }
  const said = (audioLevel: number): number =>
    talkLevel({ ...nobody, isSpeechDetected: true, audioLevel })

  it('is 0 while nobody talks, however loud it is around', () => {
    for (const audioLevel of [0, 0.2, 1]) assert.equal(talkLevel({ ...nobody, audioLevel }), 0)
  })

  it('grows with the voice of the user, from 0 in a pause to 1', () => {
    const levels = [0, 0.05, 0.25, 0.4, 0.5, 0.7, 1].map(said)
    assert.deepEqual([levels[0], levels[1]], [0, 0])
    assert.deepEqual(levels.slice(-3), [1, 1, 1])
    const [quiet, normal] = [levels[2], levels[3]]
    assert.ok(quiet > 0.3 && normal > quiet && normal < 1, `${quiet}, ${normal}`)
  })

  it('stays the same while the assistant talks, whatever its own voice does to the microphone', () => {
    const assistant = { ...nobody, isAssistantSpeaking: true }
    const levels = [0, 0.4, 1].flatMap((audioLevel) =>
      [false, true].map((isSpeechDetected) =>
        talkLevel({ ...assistant, isSpeechDetected, audioLevel })
      )
    )
    assert.equal(new Set(levels).size, 1)
    assert.ok(levels[0] > 0.3 && levels[0] < 1, `${levels[0]}`)
  })
})

describe('stateAfterPlayback', () => {
  it('returns to the finished-turn state while the microphone is on', () => {
    assert.equal(stateAfterPlayback('awake'), 'success')
  })

  it('waits for the wake phrase again when it did before', () => {
    assert.equal(stateAfterPlayback('asleep'), 'asleep')
  })

  it('goes idle after "Nghe lại" with the microphone off (never looks like listening)', () => {
    assert.equal(stateAfterPlayback('off'), 'idle')
  })
})
