import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import type { CalendarEventDTO } from '../src/shared/backend'
import { setLang } from '../src/shared/i18n'
import { dueReminders, reminderNotice } from '../src/renderer/src/utils/dueReminders'

const TZ = 'Asia/Ho_Chi_Minh'
const MINUTE = 60_000
const DAY = 1440
const time = (iso: string): number => Date.parse(`2026-${iso}+07:00`)

/** Thursday 17/12/2026, 15:00 to 16:00 in Vietnam, notified half an hour before. */
const START = time('12-17T15:00:00')
const event = (extra: Partial<CalendarEventDTO> = {}): CalendarEventDTO => ({
  id: 'e1',
  summary: 'Họp nhóm',
  start: { dateTime: '2026-12-17T15:00:00+07:00', timeZone: TZ },
  end: { dateTime: '2026-12-17T16:00:00+07:00', timeZone: TZ },
  allDay: false,
  status: 'confirmed',
  provider: 'local',
  reminders: [30],
  ...extra
})
const allDay = (date: string, reminders: number[]): CalendarEventDTO =>
  event({
    allDay: true,
    reminders,
    start: { date, dateTime: `${date}T00:00:00+07:00`, timeZone: TZ },
    end: { date, dateTime: `${date}T00:00:00+07:00`, timeZone: TZ }
  })

/** The minutes of what is due `at`, nothing having been shown before. */
const dueAt = (at: number, ...events: CalendarEventDTO[]): number[] =>
  dueReminders(events, at, new Set()).map((due) => due.minutes)

/** Shows what is due, like the app does, and remembers it. */
function screen(): (at: number, ...events: CalendarEventDTO[]) => string[] {
  const raised = new Set<string>()
  return (at, ...events) =>
    dueReminders(events, at, raised).map(({ key, event: shown, minutes }) => {
      raised.add(key)
      return reminderNotice(shown, minutes).body
    })
}

afterEach(() => setLang('vi'))

describe('dueReminders', () => {
  it('is due from the minute it is set to, not before', () => {
    const due = START - 30 * MINUTE
    assert.deepEqual(dueAt(due - 1, event()), [])
    assert.deepEqual(dueAt(due, event()), [30])
    assert.deepEqual(dueAt(START, event()), [], 'the event starts: half an hour too late')
  })

  it('is dropped when the app could not show it for more than two minutes', () => {
    const due = START - 30 * MINUTE
    assert.deepEqual(dueAt(due + 2 * MINUTE, event()), [30])
    assert.deepEqual(dueAt(due + 2 * MINUTE + 1, event()), [])
  })

  it('is dropped once the event has begun for more than a minute', () => {
    const atStart = event({ reminders: [0] })
    assert.deepEqual(dueAt(START - 1, atStart), [])
    assert.deepEqual(dueAt(START, atStart), [0])
    assert.deepEqual(dueAt(START + MINUTE, atStart), [0])
    assert.deepEqual(dueAt(START + MINUTE + 1, atStart), [])
    assert.deepEqual(dueAt(START + MINUTE + 1, event({ reminders: [1] })), [])
  })

  it('shows each of several notifications at its own time', () => {
    const show = screen()
    const meeting = event({ reminders: [0, 10, 60, DAY, 7 * DAY] })
    const shown = [7 * DAY, DAY, 60, 10, 0].map((minutes) =>
      show(START - minutes * MINUTE, meeting).map((body) => body.split(' · ')[0])
    )
    assert.deepEqual(shown, [
      ['Bắt đầu sau 1 tuần'],
      ['Bắt đầu sau 1 ngày'],
      ['Bắt đầu sau 1 giờ'],
      ['Bắt đầu sau 10 phút'],
      ['Bắt đầu ngay bây giờ']
    ])
    assert.deepEqual(dueAt(START - 29 * MINUTE, event({ reminders: [29, 30] })), [29, 30])
  })

  it('never shows one twice: read again, read twice, renamed, in another language', () => {
    const show = screen()
    const due = START - 30 * MINUTE
    assert.equal(show(due, event(), event()).length, 1, 'both lists of the calendar hold it')
    assert.deepEqual(show(due + 1, event()), [])
    const sameInstant = { dateTime: '2026-12-17T08:00:00Z', timeZone: 'UTC' }
    for (const edited of [
      event({ summary: 'Họp nhóm B', location: 'Phòng 402' }),
      event({ start: sameInstant }),
      event({ reminders: [10, 30] })
    ]) {
      assert.deepEqual(show(due + MINUTE, edited), [])
    }
    setLang('en')
    assert.deepEqual(show(due + MINUTE, event()), [])
  })

  it('never shows one twice when the event starts or stops repeating', () => {
    for (const id of ['e1_0', 'e1_20261217T080000Z']) {
      const occurrence = event({ id, repeat: 'weekly' })
      for (const [before, after] of [
        [event(), occurrence],
        [occurrence, event()]
      ]) {
        const show = screen()
        assert.equal(show(START - 30 * MINUTE, before).length, 1)
        assert.deepEqual(show(START - 29 * MINUTE, after), [])
      }
    }
  })

  it('never shows one twice when one occurrence was changed alone, which gives it another id', () => {
    const daily = (index: number, day: number): CalendarEventDTO =>
      event({
        id: `s_${index}`,
        seriesId: 's',
        repeat: 'daily',
        start: { dateTime: `2026-12-${day}T15:00:00+07:00`, timeZone: TZ }
      })
    const alone = event({ id: 'own', location: 'Phòng 402' })
    const show = screen()
    assert.equal(show(START - 30 * MINUTE, daily(3, 17), daily(4, 18)).length, 1)
    assert.deepEqual(show(START - 29 * MINUTE, alone, daily(4, 18)), [])
    assert.deepEqual(show(START - 28 * MINUTE, alone, daily(4, 18)), [], 'nor a minute later')
    assert.equal(show(START + (DAY - 30) * MINUTE, alone, daily(4, 18)).length, 1, 'the next day')
  })

  it('shows the notification that one occurrence was given alone', () => {
    const occurrence = event({ id: 's_3', seriesId: 's', repeat: 'daily' })
    const show = screen()
    assert.equal(show(START - 30 * MINUTE, occurrence).length, 1)
    const sooner = event({ id: 'own', reminders: [29, 10] })
    assert.equal(show(START - 29 * MINUTE, sooner).length, 1)
    assert.equal(show(START - 10 * MINUTE, sooner).length, 1)

    const before = screen()
    assert.deepEqual(before(START - 31 * MINUTE, occurrence), [])
    assert.equal(before(START - 30 * MINUTE, event({ id: 'own' })).length, 1, 'changed in time')
  })

  it('shows those of two events at the same time', () => {
    const show = screen()
    const other = event({ id: 'e2' })
    assert.equal(show(START - 30 * MINUTE, event(), other).length, 2)
    const late = screen()
    assert.equal(late(START - 30 * MINUTE, event()).length, 1)
    assert.equal(late(START - 29 * MINUTE, event(), other).length, 1, 'one that was added since')
  })

  it('takes another time, and other minutes, as new', () => {
    const show = screen()
    assert.equal(show(START - 30 * MINUTE, event()).length, 1)
    const later = event({ start: { dateTime: '2026-12-17T15:01:00+07:00', timeZone: TZ } })
    assert.equal(show(START - 29 * MINUTE, later).length, 1)
    assert.equal(show(START - 28 * MINUTE, event({ reminders: [28] })).length, 1)
  })

  it('shows every occurrence of a repeating event', () => {
    const show = screen()
    const daily = [17, 18].map((day) =>
      event({
        id: `e1_${day}`,
        repeat: 'daily',
        start: { dateTime: `2026-12-${day}T15:00:00+07:00`, timeZone: TZ }
      })
    )
    assert.equal(show(START - 30 * MINUTE, ...daily).length, 1)
    assert.equal(show(START + (DAY - 30) * MINUTE, ...daily).length, 1)
  })

  it('counts from midnight on this computer for an all-day event', () => {
    const midnight = new Date(2026, 11, 17).getTime()
    const trip = allDay('2026-12-17', [0, DAY])
    assert.deepEqual(dueAt(midnight - DAY * MINUTE - 1, trip), [])
    assert.deepEqual(dueAt(midnight - DAY * MINUTE, trip), [DAY])
    assert.deepEqual(dueAt(midnight, trip), [0])
    assert.deepEqual(dueAt(midnight + 9 * 60 * MINUTE, trip), [], 'in the morning it has begun')
  })

  it('leaves alone what asks for nothing or cannot be read', () => {
    const due = START - 30 * MINUTE
    for (const silent of [
      event({ reminders: undefined }),
      event({ reminders: [] }),
      event({ reminders: [-30, 30.5, 99_999, NaN] }),
      event({ status: 'cancelled' }),
      event({ start: { dateTime: 'soon' } as CalendarEventDTO['start'] }),
      event({ start: undefined as unknown as CalendarEventDTO['start'] })
    ]) {
      assert.deepEqual(dueAt(due, silent), [])
    }
  })
})

describe('reminderNotice', () => {
  const room = event({ location: ' Phòng 402\n Tòa A ' })

  it('says how long it is until the start, when that is and where, in each language', () => {
    const bodies = {
      vi: [
        'Bắt đầu sau 30 phút · 15:00, Thứ Năm 17/12 · Phòng 402 Tòa A',
        'Bắt đầu ngay bây giờ · 15:00, Thứ Năm 17/12',
        'Bắt đầu sau 1 ngày · Cả ngày, Thứ Năm 17/12'
      ],
      en: [
        'Starts in 30 minutes · 15:00, Thursday 17 Dec · Phòng 402 Tòa A',
        'Starting now · 15:00, Thursday 17 Dec',
        'Starts in 1 day · All day, Thursday 17 Dec'
      ],
      zh: [
        '30 分钟后开始 · 12月17日星期四 15:00 · Phòng 402 Tòa A',
        '现在开始 · 12月17日星期四 15:00',
        '1 天后开始 · 12月17日星期四 全天'
      ]
    }
    for (const lang of ['vi', 'en', 'zh'] as const) {
      setLang(lang)
      assert.deepEqual(
        [
          reminderNotice(room, 30),
          reminderNotice(event(), 0),
          reminderNotice(allDay('2026-12-17', [DAY]), DAY)
        ].map(({ body }) => body),
        bodies[lang]
      )
    }
  })

  it('has the title of the event', () => {
    assert.equal(reminderNotice(event(), 30).title, 'Họp nhóm')
    assert.equal(reminderNotice(event({ summary: '' }), 30).title, 'Sự kiện')
  })
})
