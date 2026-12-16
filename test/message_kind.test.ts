import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { changesCalendar, messageKind, shownKind } from '../src/renderer/src/utils/messageKind'

const kind = (intent: string, extra: Partial<Parameters<typeof messageKind>[0]> = {}): string =>
  messageKind({ intent, success: true, asks: false, ...extra })

describe('messageKind', () => {
  it('gives each thing done to the calendar its own kind', () => {
    assert.deepEqual(
      [
        'CREATE_EVENT',
        'UPDATE_EVENT',
        'DELETE_EVENT',
        'LIST_EVENTS',
        'SHOW_EVENT',
        'CHECK_AVAILABILITY',
        'CHAT',
        'REJECT_ACTION'
      ].map((intent) => kind(intent)),
      ['created', 'updated', 'deleted', 'list', 'list', 'availability', 'chat', 'cancelled']
    )
  })

  it('marks what waits for the user, whatever it is about', () => {
    for (const intent of ['CREATE_EVENT', 'DELETE_EVENT', 'UPDATE_EVENT', 'CHAT'])
      assert.equal(kind(intent, { asks: true, success: false }), 'question')
  })

  it('shows a confirmation as what was confirmed', () => {
    assert.equal(kind('CONFIRM_ACTION', { confirmed: 'DELETE_EVENT' }), 'deleted')
    assert.equal(kind('CONFIRM_ACTION', { confirmed: 'UPDATE_EVENT' }), 'updated')
    assert.equal(kind('CONFIRM_ACTION'), 'done')
    assert.equal(kind('CONFIRM_ACTION', { confirmed: 'DELETE_EVENT', success: false }), 'attention')
  })

  it('never shows something that failed as done', () => {
    assert.equal(kind('CREATE_EVENT', { success: false }), 'attention')
    assert.equal(kind('SHOW_EVENT', { success: false }), 'attention')
    assert.equal(kind('UNKNOWN', { success: false }), 'problem')
    assert.equal(kind('ERROR', { success: false, asks: true }), 'problem')
  })

  it('reads an intent of a newer server as plain talk', () => {
    assert.equal(kind('SOMETHING_NEW'), 'chat')
  })
})

describe('shownKind', () => {
  it('stops asking for attention once a question can no longer be answered', () => {
    assert.equal(shownKind('question', true), 'question')
    assert.equal(shownKind('question', false), 'answered')
    assert.equal(shownKind('deleted', false), 'deleted')
  })
})

describe('changesCalendar', () => {
  it('is true only after something was really changed or confirmed', () => {
    for (const intent of ['CREATE_EVENT', 'UPDATE_EVENT', 'DELETE_EVENT', 'CONFIRM_ACTION']) {
      assert.equal(changesCalendar({ intent, success: true }), true)
      assert.equal(changesCalendar({ intent, success: false }), false)
    }
    for (const intent of ['LIST_EVENTS', 'SHOW_EVENT', 'CHAT', 'REJECT_ACTION', 'ERROR'])
      assert.equal(changesCalendar({ intent, success: true }), false)
  })
})
