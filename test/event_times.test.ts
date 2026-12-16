import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { CalendarEventDTO } from '../src/shared/backend'
import {
  addDays,
  addMonths,
  daysBetween,
  eventTimes,
  isDate,
  monthsBetween,
  startingAt,
  timesProblem,
  wallTime,
  weekdayOf,
  withAllDay,
  zonedIso,
  zonedTimes,
  type EventTimes
} from '../src/renderer/src/utils/eventTimes'

const VN = 'Asia/Ho_Chi_Minh'
const NEW_YORK = 'America/New_York'

/** "16 10:00 – 16 11:00" of December 2026. */
const hours = (text: string): EventTimes => {
  const [startDay, startTime, , endDay, endTime] = text.split(' ')
  const date = (day: string): string => (day === '-' ? '' : `2026-12-${day}`)
  const time = (clock: string): string => (clock === '-' ? '' : clock)
  return {
    allDay: false,
    startDate: date(startDay),
    startTime: time(startTime),
    endDate: date(endDay),
    endTime: time(endTime)
  }
}
const told = ({ startDate, startTime, endDate, endTime }: EventTimes): string =>
  `${startDate.slice(8) || '-'} ${startTime || '-'} – ${endDate.slice(8) || '-'} ${endTime || '-'}`
const days = (startDate: string, endDate: string): EventTimes => ({
  allDay: true,
  startDate,
  endDate,
  startTime: '09:00',
  endTime: '10:00'
})

describe('days of the calendar', () => {
  it('counts them across months, years and leap days', () => {
    assert.equal(addDays('2026-12-31', 1), '2027-01-01')
    assert.equal(addDays('2028-03-01', -1), '2028-02-29')
    assert.equal(daysBetween('2026-12-16', '2027-01-02'), 17)
    assert.equal(daysBetween('2026-12-16', '2026-12-14'), -2)
    assert.equal(addMonths('2026-12-16', 3), '2027-03-16')
    assert.equal(addMonths('2026-12-31', 2), '2027-02-28')
    assert.equal(addMonths('2026-12-31', 60), '2031-12-31')
    assert.equal(addMonths('2027-01-31', -2), '2026-11-30')
    assert.equal(monthsBetween('2026-12-31', '2027-02-01'), 2)
    assert.equal(monthsBetween('2027-02-01', '2026-12-31'), -2)
  })

  it('knows their weekday', () => {
    const week = ['14', '15', '16', '17', '18', '19', '20'].map((day) =>
      weekdayOf(`2026-12-${day}`)
    )
    assert.deepEqual(week, ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
  })

  it('takes a date whose year is still being typed for none', () => {
    for (const typed of ['', '0002-12-16', '0202-12-16', '1066-12-16', '2026-12'])
      assert.equal(isDate(typed), false, typed)
    assert.equal(isDate('2026-12-16'), true)
  })
})

describe('clock times in a time zone', () => {
  it('reads what the calendar and the clock show at an instant', () => {
    assert.deepEqual(wallTime('2026-12-16T17:00:00Z', VN), { date: '2026-12-17', time: '00:00' })
    assert.deepEqual(wallTime('2026-12-16T10:00:00+07:00', NEW_YORK), {
      date: '2026-12-15',
      time: '22:00'
    })
    assert.equal(wallTime(undefined, VN), null)
    assert.equal(wallTime('soon', VN), null)
    assert.ok(wallTime('2026-12-16T17:00:00Z', 'Mars/Olympus'), 'the zone of this machine')
  })

  it('writes them with the offset of the day, in summer and in winter', () => {
    const at = (date: string, time: string, zone: string): string => zonedIso({ date, time }, zone)
    assert.equal(at('2026-12-16', '10:00', VN), '2026-12-16T10:00:00+07:00')
    assert.equal(at('2026-12-16', '10:00', NEW_YORK), '2026-12-16T10:00:00-05:00')
    assert.equal(at('2026-07-16', '10:00', NEW_YORK), '2026-07-16T10:00:00-04:00')
    assert.equal(at('2026-12-16', '10:00', 'Asia/Kolkata'), '2026-12-16T10:00:00+05:30')
    assert.equal(at('2026-12-16', '10:00', 'UTC'), '2026-12-16T10:00:00+00:00')
  })

  it('minds the days on which the clocks are set', () => {
    const at = (date: string, time: string, zone = NEW_YORK): string =>
      zonedIso({ date, time }, zone)
    // Set forward at 02:00: there is no 02:30, it is an hour later.
    assert.equal(at('2026-03-08', '01:59'), '2026-03-08T01:59:00-05:00')
    assert.equal(at('2026-03-08', '02:30'), '2026-03-08T03:30:00-04:00')
    assert.equal(at('2026-03-08', '03:00'), '2026-03-08T03:00:00-04:00')
    // Set back at 02:00: 01:30 comes twice, the first one counts.
    assert.equal(at('2026-11-01', '01:30'), '2026-11-01T01:30:00-04:00')
    assert.equal(at('2026-11-01', '02:00'), '2026-11-01T02:00:00-05:00')
    assert.equal(at('2026-10-25', '02:30', 'Europe/Berlin'), '2026-10-25T02:30:00+02:00')
    assert.equal(at('2026-03-29', '02:30', 'Europe/Berlin'), '2026-03-29T03:30:00+02:00')
    // There is no midnight on this day.
    assert.equal(at('2026-03-29', '00:00', 'Asia/Beirut'), '2026-03-29T01:00:00+03:00')
  })

  it('gives back every half hour of those days', () => {
    for (const zone of [VN, NEW_YORK, 'Europe/Berlin', 'Australia/Lord_Howe', 'Pacific/Apia']) {
      for (let at = Date.parse('2026-01-01T00:00:00Z'); at < Date.parse('2027-01-01');) {
        const wall = wallTime(new Date(at).toISOString(), zone)
        assert.ok(wall)
        const iso = zonedIso(wall, zone)
        assert.deepEqual(wallTime(iso, zone), wall, `${zone} ${iso}`)
        const twice = at - Date.parse(iso)
        assert.ok(twice === 0 || twice === 3_600_000 || twice === 1_800_000, `${zone} ${iso}`)
        at += 11 * 1_800_000
      }
    }
  })
})

describe('the times of an event', () => {
  const event = (start: string, end: string, timeZone = VN): CalendarEventDTO => ({
    id: 'e1',
    summary: 'Họp nhóm',
    start: { dateTime: start, timeZone },
    end: { dateTime: end, timeZone },
    allDay: false,
    status: 'confirmed',
    provider: 'google'
  })

  it('are shown in its own time zone, and go back as they came', () => {
    const late = event('2026-12-16T23:00:00+07:00', '2026-12-17T00:30:00+07:00')
    const times = eventTimes(late)
    assert.equal(told(times), '16 23:00 – 17 00:30')
    const { start, end, allDay } = zonedTimes(times, VN)
    assert.deepEqual({ start, end, allDay }, { start: late.start, end: late.end, allDay: false })
    // The same instants on the other side of the world.
    const away = eventTimes(event(late.start.dateTime, late.end.dateTime, NEW_YORK))
    assert.equal(told(away), '16 11:00 – 16 12:30')
  })

  it('name the last day of whole days, whose end is the day after', () => {
    const allDay: CalendarEventDTO = {
      ...event('2026-12-16T00:00:00+07:00', '2026-12-19T00:00:00+07:00'),
      allDay: true
    }
    allDay.start = { ...allDay.start, date: '2026-12-16' }
    allDay.end = { ...allDay.end, date: '2026-12-19' }
    const times = eventTimes(allDay)
    assert.deepEqual(times, days('2026-12-16', '2026-12-18'))
    assert.deepEqual(zonedTimes(times, VN), {
      allDay: true,
      start: allDay.start,
      end: allDay.end
    })
  })

  it('are empty when they cannot be read', () => {
    assert.equal(told(eventTimes(event('', 'soon'))), '- - – - -')
  })
})

describe('startingAt', () => {
  const start = (day: string, time: string): { date: string; time: string } => ({
    date: day && `2026-12-${day}`,
    time
  })

  it('takes the end along, so the event lasts as long as before', () => {
    const before = hours('16 10:00 – 16 11:30')
    assert.equal(told(startingAt(before, start('18', '10:00'))), '18 10:00 – 18 11:30')
    assert.equal(told(startingAt(before, start('16', '23:00'))), '16 23:00 – 17 00:30')
    assert.deepEqual(
      startingAt(days('2026-12-16', '2026-12-18'), { date: '2026-12-30', time: '09:00' }),
      days('2026-12-30', '2027-01-01')
    )
  })

  it('leaves the end where it is while the start is half typed', () => {
    const before = hours('16 10:00 – 16 11:00')
    assert.equal(told(startingAt(before, start('', '10:00'))), '- 10:00 – 16 11:00')
    const year = startingAt(before, { date: '0202-12-18', time: '10:00' })
    assert.deepEqual([year.startDate, year.endDate], ['0202-12-18', '2026-12-16'])
    // The next step is counted from before the typing too.
    assert.equal(told(startingAt(before, start('18', '10:00'))), '18 10:00 – 18 11:00')
  })

  it('keeps an end that was set first, when the start then goes ahead of it', () => {
    const endFirst = hours('16 10:00 – 16 09:00')
    assert.equal(told(startingAt(endFirst, start('16', '07:30'))), '16 07:30 – 16 09:00')
    assert.equal(told(startingAt(endFirst, start('16', '14:00'))), '16 14:00 – 16 15:00')
    assert.equal(
      told(startingAt(hours('16 10:00 – - -'), start('17', '08:00'))),
      '17 08:00 – 17 09:00'
    )
    assert.deepEqual(
      startingAt(days('2026-12-16', '2026-12-10'), { date: '2026-12-20', time: '09:00' }),
      days('2026-12-20', '2026-12-20')
    )
  })
})

describe('withAllDay', () => {
  const there = (text: string): EventTimes => withAllDay(hours(text), true)
  const back = (text: string): string => told(withAllDay(there(text), false))

  it('covers the days the event was on, and gives its hours back', () => {
    assert.equal(there('16 10:00 – 16 11:00').endDate, '2026-12-16')
    assert.equal(there('16 22:00 – 18 01:00').endDate, '2026-12-18')
    for (const text of ['16 10:00 – 16 11:00', '16 22:00 – 18 01:00', '16 22:00 – 17 00:00'])
      assert.equal(back(text), text)
  })

  it('does not count a day of which only midnight was left', () => {
    assert.equal(there('16 22:00 – 17 00:00').endDate, '2026-12-16')
  })

  it('gives an event that had no hours some', () => {
    const { allDay, ...rest } = withAllDay(days('2026-12-16', '2026-12-16'), false)
    assert.equal(allDay, false)
    assert.equal(told({ allDay, ...rest }), '16 09:00 – 16 10:00')
  })

  it('leaves a date alone that is missing', () => {
    assert.equal(told(withAllDay(hours('16 10:00 – - 11:00'), true)), '16 10:00 – - 11:00')
  })
})

describe('timesProblem', () => {
  it('wants each date and time, and an end after the start', () => {
    for (const [text, problem] of [
      ['16 10:00 – 16 10:01', null],
      ['16 10:00 – 16 10:00', 'order'],
      ['16 10:00 – 15 11:00', 'order'],
      ['- 10:00 – 16 11:00', 'time'],
      ['16 - – 16 11:00', 'time'],
      ['16 10:00 – - 11:00', 'time'],
      ['16 10:00 – 16 -', 'time']
    ] as const)
      assert.equal(timesProblem(hours(text), VN), problem, text)
    assert.equal(
      timesProblem({ ...hours('16 10:00 – 16 11:00'), endDate: '0202-12-16' }, VN),
      'time'
    )
  })

  it('needs no hours for whole days, of which one is enough', () => {
    const whole = { ...days('2026-12-16', '2026-12-16'), startTime: '', endTime: '' }
    assert.equal(timesProblem(whole, VN), null)
    assert.equal(timesProblem(days('2026-12-16', '2026-12-15'), VN), 'order')
  })

  it('goes by the instants on a day on which the clocks are set', () => {
    const night = (startTime: string, endTime: string): EventTimes => ({
      allDay: false,
      startDate: '2026-03-08',
      endDate: '2026-03-08',
      startTime,
      endTime
    })
    // 02:30 is 03:30 that day.
    assert.equal(timesProblem(night('02:30', '03:00'), NEW_YORK), 'order')
    assert.equal(timesProblem(night('01:30', '03:00'), NEW_YORK), null)
  })
})
