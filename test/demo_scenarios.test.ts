import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { dayAndHour, says, withDays } from './demo/days'
import { scenarioPart, writtenPart } from './demo/document'
import { SCENARIOS } from './demo/scenarios'

describe('the demo conversations', () => {
  it('stand in docs/demo-scenarios.md as they are checked (pnpm demo:check --write)', () => {
    assert.equal(writtenPart(), scenarioPart())
  })

  it('each say something and leave the calendar listed', () => {
    for (const { title, steps, calendar } of SCENARIOS) {
      assert.ok(steps.length > 0 && calendar.length > 0, title)
      assert.equal(new Set(calendar).size, calendar.length, title)
    }
  })
})

describe('the days of the demo', () => {
  // 23:30 on Wednesday 16 December in Vietnam, still the afternoon in London.
  const now = new Date('2026-12-16T16:30:00Z')

  it('are those of Vietnam, written as the assistant writes them', () => {
    assert.equal(withDays('[ngày mai]', now), 'Thứ Năm 17/12/2026')
    assert.equal(withDays('[ngày mốt]', now, 'en'), 'Friday, 18/12/2026')
    assert.equal(withDays('[ngày mai]', now, 'zh'), '2026年12月17日星期四')
    assert.equal(withDays('[ngày mai]', new Date('2026-12-31T10:00:00Z')), 'Thứ Sáu 01/01/2027')
  })

  it('read an event of the server', () => {
    assert.deepEqual(dayAndHour('2026-12-17T15:00:00.000+07:00'), {
      day: 'Thứ Năm 17/12/2026',
      hour: '15:00'
    })
  })

  it('take any of the three weekdays for the first lesson, and nothing else', () => {
    assert.ok(says('Đã tạo (19:00, Thứ Sáu 18/12/2026).', '(19:00, [buổi đầu]).'))
    assert.ok(!says('Đã tạo (19:00, Thứ Năm 17/12/2026).', '(19:00, [buổi đầu]).'))
    assert.ok(!says('Đã tạo (19h00, Thứ Sáu 18/12/2026).', '(19:00, [buổi đầu]).'))
  })
})
