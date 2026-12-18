import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import type { CalendarEventDTO, Weekday } from '../src/shared/backend'
import { setLang } from '../src/shared/i18n'
import {
  agendaGroupOf,
  agendaOf,
  agendaQueries,
  agendaView,
  agendaWhen,
  clockTime,
  dayLabel,
  isHappening,
  isOccurrence,
  isSameEvent,
  isSeries,
  queryAfter,
  seriesId
} from '../src/renderer/src/utils/agenda'

const TZ = 'Asia/Ho_Chi_Minh'
/** Wednesday 16/12/2026, 10:30 in Vietnam. */
const NOW = Date.parse('2026-12-16T10:30:00+07:00')

const at = (
  id: string,
  start: string,
  end: string,
  extra: Partial<CalendarEventDTO> = {}
): CalendarEventDTO => ({
  id,
  summary: id,
  start: { dateTime: `2026-${start}:00+07:00`, timeZone: TZ },
  end: { dateTime: `2026-${end}:00+07:00`, timeZone: TZ },
  allDay: false,
  status: 'confirmed',
  provider: 'local',
  ...extra
})
const allDay = (id: string, date: string, endExclusive: string): CalendarEventDTO => ({
  ...at(id, '12-16T00:00', '12-17T00:00'),
  allDay: true,
  start: { date, dateTime: `${date}T00:00:00+07:00`, timeZone: TZ },
  end: { date: endExclusive, dateTime: `${endExclusive}T00:00:00+07:00`, timeZone: TZ }
})
const ids = (events: CalendarEventDTO[]): string[] => events.map((event) => event.id)
/** An event at instants written in full, of any year, in a time zone. */
const timed = (id: string, start: string, end: string, timeZone = TZ): CalendarEventDTO => ({
  ...at(id, '12-16T00:00', '12-16T01:00'),
  start: { dateTime: start, timeZone },
  end: { dateTime: end, timeZone }
})
/** An hour on a day, in Vietnam. */
const onDay = (date: string): CalendarEventDTO =>
  timed(date, `${date}T09:00:00+07:00`, `${date}T10:00:00+07:00`)

afterEach(() => setLang('vi'))

describe('agendaOf', () => {
  it('splits at now: the next ones first, the latest ones that ended first', () => {
    const { upcoming, recent } = agendaOf(
      [
        at('tomorrow', '12-17T09:00', '12-17T10:00'),
        at('running', '12-16T10:00', '12-16T11:00'),
        at('monday', '12-14T09:00', '12-14T10:00'),
        at('this morning', '12-16T08:00', '12-16T09:00'),
        at('tonight', '12-16T19:00', '12-16T20:00')
      ],
      NOW
    )
    assert.deepEqual(ids(upcoming), ['running', 'tonight', 'tomorrow'])
    assert.deepEqual(ids(recent), ['this morning', 'monday'])
  })

  it('counts an event that ends right now as over', () => {
    const { upcoming, recent } = agendaOf([at('a', '12-16T09:30', '12-16T10:30')], NOW)
    assert.deepEqual([ids(upcoming), ids(recent)], [[], ['a']])
  })

  it('shows five upcoming and three recent ones, none older than a week', () => {
    const days = ['17', '18', '19', '20', '21', '22', '23']
    const past = ['15', '14', '13', '12', '08']
    const { upcoming, recent } = agendaOf(
      [...days, ...past].map((day) => at(day, `12-${day}T09:00`, `12-${day}T10:00`)),
      NOW
    )
    assert.deepEqual(ids(upcoming), ['17', '18', '19', '20', '21'])
    assert.deepEqual(ids(recent), ['15', '14', '13'])
    assert.deepEqual(agendaOf([at('old', '12-08T09:00', '12-08T10:00')], NOW).recent, [])
  })

  it('shows an event that both lists hold once, in its latest copy', () => {
    const running = at('r', '12-16T10:00', '12-16T11:00')
    const { upcoming, recent } = agendaOf([running, { ...running, summary: 'new' }], NOW)
    assert.deepEqual(
      upcoming.map((event) => event.summary),
      ['new']
    )
    assert.deepEqual(recent, [])
  })

  it('gives a repeating event one row in each list: its next and its latest occurrence', () => {
    const daily = ['13', '14', '15', '17', '18', '19', '20', '21', '22'].map((day) =>
      at(`s_${Number(day) - 10}`, `12-${day}T09:00`, `12-${day}T10:00`, { repeat: 'daily' })
    )
    const { upcoming, recent } = agendaOf(
      [
        ...daily,
        at('exam', '12-22T13:00', '12-22T14:00'),
        at('lunch', '12-13T12:00', '12-13T13:00')
      ],
      NOW
    )
    assert.deepEqual(ids(upcoming), ['s_7', 'exam'])
    assert.deepEqual(ids(recent), ['s_5', 'lunch'])
  })

  it('keeps events that do not repeat apart, however alike their ids are', () => {
    const { upcoming } = agendaOf(
      [at('id_1', '12-17T09:00', '12-17T10:00'), at('id_2', '12-18T09:00', '12-18T10:00')],
      NOW
    )
    assert.deepEqual(ids(upcoming), ['id_1', 'id_2'])
  })

  it('leaves out cancelled events and ones without a readable time', () => {
    const broken = at('b', '12-17T09:00', '12-17T10:00')
    const { upcoming } = agendaOf(
      [
        at('c', '12-17T09:00', '12-17T10:00', { status: 'cancelled' }),
        { ...broken, start: { dateTime: 'soon', timeZone: TZ } },
        { ...broken, end: { dateTime: '', timeZone: TZ } }
      ],
      NOW
    )
    assert.deepEqual(upcoming, [])
  })
})

describe('agendaGroupOf', () => {
  const group = (event: CalendarEventDTO, now = NOW, weekStart?: Weekday): string =>
    agendaGroupOf(event, now, weekStart)

  it('puts what starts by Sunday into this week, then the rest of the month, then what comes after', () => {
    assert.equal(group(at('today', '12-16T14:00', '12-16T15:00')), 'thisWeek')
    assert.equal(group(at('sunday night', '12-20T23:30', '12-20T23:45')), 'thisWeek')
    assert.equal(group(at('monday', '12-21T09:00', '12-21T10:00')), 'thisMonth')
    assert.equal(group(at('new year eve', '12-31T20:00', '12-31T23:00')), 'thisMonth')
    assert.equal(group(onDay('2027-01-01')), 'later')
  })

  it('counts the days in the time zone of the event, as its label does', () => {
    // 23:30 on Sunday in Vietnam is already Monday in Tokyo.
    const late = at('late', '12-20T23:30', '12-20T23:45')
    late.start.timeZone = 'Asia/Tokyo'
    assert.equal(group(late), 'thisMonth')
    assert.match(dayLabel(late, NOW), /21\/12$/)
  })

  it('reads all-day events by their date, and keeps one that began before this week in it', () => {
    assert.equal(group(allDay('sunday', '2026-12-20', '2026-12-21')), 'thisWeek')
    assert.equal(group(allDay('monday', '2026-12-21', '2026-12-22')), 'thisMonth')
    assert.equal(group(at('trip', '12-12T09:00', '12-17T18:00')), 'thisWeek')
    assert.equal(group(allDay('holidays', '2026-11-30', '2026-12-19')), 'thisWeek')
  })

  it('can begin the week on Sunday', () => {
    assert.equal(group(at('saturday', '12-19T09:00', '12-19T10:00'), NOW, 'sun'), 'thisWeek')
    assert.equal(group(at('sunday', '12-20T09:00', '12-20T10:00'), NOW, 'sun'), 'thisMonth')
  })

  it('follows the week across the end of the month and of the year', () => {
    // Wednesday 30/12: the week goes on in January, and nothing is left of this month after it.
    const lastWeek = Date.parse('2026-12-30T10:00:00+07:00')
    assert.equal(group(onDay('2027-01-02'), lastWeek), 'thisWeek')
    assert.equal(group(onDay('2027-01-04'), lastWeek), 'later')
    const { groups } = agendaView([onDay('2027-01-04'), onDay('2027-01-02')], lastWeek)
    assert.deepEqual(
      groups.map(({ id }) => id),
      ['thisWeek', 'later']
    )
    // On Sunday evening Monday is next week.
    assert.equal(group(onDay('2026-12-21'), Date.parse('2026-12-20T22:00:00+07:00')), 'thisMonth')
    // Tuesday 1/12: the week began in November.
    const first = Date.parse('2026-12-01T10:00:00+07:00')
    assert.equal(group(onDay('2026-12-06'), first), 'thisWeek')
    assert.equal(group(onDay('2026-12-07'), first), 'thisMonth')
  })

  it('counts days, not hours, on the day the clocks go back', () => {
    // Sunday 1/11/2026 in New York, the last day of summer time.
    const now = Date.parse('2026-11-01T12:00:00-05:00')
    const inNewYork = (start: string, end: string): CalendarEventDTO =>
      timed(start, start, end, 'America/New_York')
    assert.equal(
      group(inNewYork('2026-11-01T23:30:00-05:00', '2026-11-01T23:59:00-05:00'), now),
      'thisWeek'
    )
    assert.equal(
      group(inNewYork('2026-11-02T00:30:00-05:00', '2026-11-02T01:30:00-05:00'), now),
      'thisMonth'
    )
    assert.equal(
      group(inNewYork('2026-12-01T09:00:00-05:00', '2026-12-01T10:00:00-05:00'), now),
      'later'
    )
  })
})

describe('agendaView', () => {
  const view = (events: CalendarEventDTO[], now = NOW): [string, string[]][] =>
    agendaView(events, now).groups.map(({ id, events: rows }) => [id, ids(rows)])

  it('groups what has not ended in time order, the one going on first, and leaves out empty groups', () => {
    assert.deepEqual(
      view([
        onDay('2027-01-05'),
        at('tomorrow', '12-17T09:00', '12-17T10:00'),
        at('this morning', '12-16T08:00', '12-16T09:00'),
        at('running', '12-16T10:00', '12-16T11:00')
      ]),
      [
        ['thisWeek', ['running', 'tomorrow']],
        ['later', ['2027-01-05']]
      ]
    )
    assert.deepEqual(agendaView([], NOW), { groups: [], recent: [] })
  })

  it('orders a group by start, then end, then title', () => {
    assert.deepEqual(
      view([
        at('b', '12-17T09:00', '12-17T10:00'),
        at('long', '12-17T09:00', '12-17T12:00'),
        at('a', '12-17T09:00', '12-17T10:00'),
        at('early', '12-17T08:00', '12-17T09:00')
      ]),
      [['thisWeek', ['early', 'a', 'b', 'long']]]
    )
  })

  it('gives a repeating event one row, in the group of its next day', () => {
    const daily = ['15', '17', '18', '19', '20', '21', '22', '28'].map((day) =>
      at(`s_${day}`, `12-${day}T09:00`, `12-${day}T10:00`, { repeat: 'daily' })
    )
    assert.deepEqual(view([...daily, at('exam', '12-22T13:00', '12-22T14:00')]), [
      ['thisWeek', ['s_17']],
      ['thisMonth', ['exam']]
    ])
  })

  it('shows thirty rows of this week at most, twenty of the month and ten after it, the next ones', () => {
    const hourly = (prefix: string, count: number, from: string): CalendarEventDTO[] =>
      Array.from({ length: count }, (_, i) => {
        const start = Date.parse(from) + i * 3_600_000
        const iso = (ms: number): string => new Date(ms).toISOString()
        return timed(`${prefix}${i}`, iso(start), iso(start + 1_800_000))
      })
    const shown = view([
      ...hourly('w', 35, '2026-12-17T00:00:00+07:00'),
      ...hourly('m', 25, '2026-12-22T00:00:00+07:00'),
      ...hourly('l', 15, '2027-01-05T00:00:00+07:00')
    ])
    assert.deepEqual(
      shown.map(([id, rows]) => [id, rows.length, rows[0], rows.at(-1)]),
      [
        ['thisWeek', 30, 'w0', 'w29'],
        ['thisMonth', 20, 'm0', 'm19'],
        ['later', 10, 'l0', 'l9']
      ]
    )
  })

  it('leaves out cancelled events and ones without a readable time', () => {
    const broken = at('b', '12-17T09:00', '12-17T10:00')
    assert.deepEqual(
      view([
        at('c', '12-17T09:00', '12-17T10:00', { status: 'cancelled' }),
        { ...broken, start: { dateTime: 'soon', timeZone: TZ } },
        { ...broken, id: 'b2', end: { dateTime: '', timeZone: TZ } }
      ]),
      []
    )
  })

  it('takes the days of this machine for a time zone it does not know', () => {
    // Noon UTC is the same day in every time zone of the world but the farthest east, which is still this week.
    const odd = timed('odd', '2026-12-17T12:00:00Z', '2026-12-17T13:00:00Z', 'Not/AZone')
    assert.deepEqual(view([odd]), [['thisWeek', ['odd']]])
  })

  it('shows what has just ended as the short list does', () => {
    const past = ['15', '14', '13', '12', '11'].map((day) =>
      at(`past ${day}`, `12-${day}T09:00`, `12-${day}T10:00`)
    )
    const events = [...past, at('this morning', '12-16T08:00', '12-16T09:00'), onDay('2027-01-05')]
    const { recent } = agendaView(events, NOW)
    assert.deepEqual(recent, agendaOf(events, NOW).recent)
    assert.deepEqual(ids(recent), ['this morning', 'past 15', 'past 14'])
  })
})

describe('isHappening', () => {
  it('is true from the start until the end of a timed event only', () => {
    const event = at('a', '12-16T10:30', '12-16T11:00')
    assert.equal(isHappening(event, NOW), true)
    assert.equal(isHappening(event, NOW - 1), false)
    assert.equal(isHappening(event, NOW + 30 * 60_000), false)
    assert.equal(isHappening(allDay('d', '2026-12-16', '2026-12-17'), NOW), false)
  })
})

describe('agendaQueries', () => {
  it('asks for what is ahead and for the last seven days', () => {
    const { upcoming, recent } = agendaQueries(new Date(NOW))
    assert.equal(upcoming.timeMin, '2026-12-16T03:30:00.000Z')
    assert.equal(upcoming.timeMax, undefined)
    assert.equal(recent.timeMin, '2026-12-09T03:30:00.000Z')
    assert.equal(recent.timeMax, '2026-12-16T03:30:00.000Z')
    assert.deepEqual([upcoming.maxResults, recent.maxResults], [250, 250])
  })
})

describe('queryAfter', () => {
  const HOUR = 3_600_000
  const DAY = 24 * HOUR
  /** A calendar with `perDay` events on each of the next 60 days, each an hour long, and its answers. */
  const read = (perDay: number): { requests: number; known: Set<string> } => {
    const starts = Array.from({ length: 60 * perDay }, (_, i) => NOW + (i * DAY) / perDay)
    const known = new Set<string>()
    let requests = 0
    let query: ReturnType<typeof queryAfter> = agendaQueries(new Date(NOW)).upcoming
    while (query) {
      const { timeMin = '', timeMax, maxResults } = query
      const answer = starts
        .filter((start) => start + HOUR > Date.parse(timeMin))
        .filter((start) => !timeMax || start < Date.parse(timeMax))
        .slice(0, maxResults)
        .map((start) => ({
          ...at(String(start), '12-17T09:00', '12-17T10:00'),
          start: { dateTime: new Date(start).toISOString(), timeZone: TZ }
        }))
      answer.forEach((event) => known.add(event.id))
      requests++
      assert.ok(requests < 10, 'it ends')
      query = queryAfter(query, answer, new Date(NOW))
    }
    for (const start of starts) {
      if (start < NOW + 29 * DAY) assert.ok(known.has(String(start)), `${perDay} a day: ${start}`)
    }
    return { requests, known }
  }

  it('is content with one answer that holds everything or reaches four weeks and a day', () => {
    assert.deepEqual([read(1).requests, read(1).known.size], [1, 60])
    assert.deepEqual([read(8).requests, read(8).known.size], [1, 250])
  })

  it('goes on where a full answer ends, no further than needed', () => {
    const { requests, known } = read(24)
    assert.deepEqual([requests, known.size], [3, 29 * 24])
  })

  it('gives up when an answer brings it no further', () => {
    const same = Array.from({ length: 250 }, (_, i) => at(`${i}`, '12-17T09:00', '12-17T10:00'))
    const first = agendaQueries(new Date(NOW)).upcoming
    const second = queryAfter(first, same, new Date(NOW))
    assert.equal(second?.timeMin, '2026-12-17T02:00:00.000Z')
    assert.equal(queryAfter(second ?? first, same, new Date(NOW)), null)
  })
})

describe('dayLabel', () => {
  const label = (date: string): string => dayLabel(at('x', `${date}T09:00`, `${date}T10:00`), NOW)

  it('says the days around today in words', () => {
    assert.equal(label('12-16'), 'Hôm nay')
    assert.equal(label('12-17'), 'Ngày mai')
    assert.equal(label('12-15'), 'Hôm qua')
    setLang('en')
    assert.equal(label('12-17'), 'Tomorrow')
    setLang('zh')
    assert.equal(label('12-15'), '昨天')
  })

  it('gives the weekday and the date of other days, with the year only when it is another one', () => {
    // "Th 6" or "Thứ 6", as the runtime's language data has it.
    assert.match(label('12-18'), /^Th(ứ)? 6, 18\/12$/)
    assert.doesNotMatch(label('12-18'), /2026/)
    const next = at('n', '12-17T09:00', '12-17T10:00')
    next.start.dateTime = '2027-01-05T09:00:00+07:00'
    assert.match(dayLabel(next, NOW), /2027/)
  })

  it('counts days in the time zone of the event', () => {
    // 23:30 on the 16th in Vietnam is still the afternoon there, but already the 17th in Tokyo.
    const late = at('l', '12-16T23:30', '12-16T23:45')
    assert.equal(dayLabel(late, NOW), 'Hôm nay')
    late.start.timeZone = 'Asia/Tokyo'
    assert.equal(dayLabel(late, NOW), 'Ngày mai')
  })

  it('reads the date of an all-day event as it is written', () => {
    assert.equal(dayLabel(allDay('d', '2026-12-17', '2026-12-18'), NOW), 'Ngày mai')
  })
})

describe('agendaWhen', () => {
  it('joins the day and the hours', () => {
    assert.equal(agendaWhen(at('a', '12-16T09:00', '12-16T10:00'), NOW), 'Hôm nay · 09:00 – 10:00')
    assert.equal(agendaWhen(allDay('d', '2026-12-17', '2026-12-18'), NOW), 'Ngày mai · Cả ngày')
  })

  it('writes midnight as 00:00 and survives an unknown time zone', () => {
    assert.equal(clockTime('2026-12-16T00:00:00+07:00', TZ), '00:00')
    assert.match(clockTime('2026-12-16T00:00:00+07:00', 'Not/AZone'), /^\d\d:\d\d$/)
    assert.equal(clockTime(undefined), '')
  })
})

describe('seriesId', () => {
  const id = (of: string, repeat?: CalendarEventDTO['repeat']): string =>
    seriesId({ id: of, ...(repeat ? { repeat } : {}) })

  it('is the one the calendar names', () => {
    const google = { id: 'abc123_20261216T030000Z', seriesId: 'abc123' }
    assert.equal(seriesId({ ...google, repeat: 'weekly' }), 'abc123')
    assert.equal(seriesId(google), 'abc123', 'also when the rule could not be read')
    assert.equal(seriesId({ id: 's_3', repeat: 'daily', seriesId: 'other' }), 'other')
  })

  it('is read from the id in replies from before that', () => {
    const local = '3f2b8c1e-0000-4000-8000-00000000abcd'
    assert.equal(id(`${local}_12`, 'daily'), local)
    assert.equal(id(local, 'daily'), local)
    assert.equal(id('abc123_20261216T030000Z', 'weekly'), 'abc123')
    assert.equal(id('abc123_20261216', 'custom'), 'abc123')
    // "This and the following" events of Google Calendar are a series of their own.
    assert.equal(id('abc_R20261216T030000_20261223T030000Z', 'weekly'), 'abc_R20261216T030000')
  })

  it('is the own id of an event that happens once', () => {
    assert.equal(id('abc_12'), 'abc_12')
    assert.equal(id('_60q30c1g', 'weekly'), '_60q30c1g')
  })

  it('tells an occurrence from the event itself and from one that happens once', () => {
    const kind = (event: Parameters<typeof isSeries>[0]): boolean[] => [
      isOccurrence(event),
      isSeries(event)
    ]
    assert.deepEqual(kind({ id: 's_3', repeat: 'daily', seriesId: 's' }), [true, false])
    assert.deepEqual(kind({ id: 's_3', repeat: 'daily' }), [true, false])
    assert.deepEqual(kind({ id: 's', repeat: 'daily' }), [false, true])
    assert.deepEqual(kind({ id: 'x' }), [false, false])
  })
})

describe('isSameEvent', () => {
  const occurrence = (
    index: number,
    day: number,
    extra: Partial<CalendarEventDTO> = {}
  ): CalendarEventDTO =>
    at(`s_${index}`, `12-${day}T09:00`, `12-${day}T10:00`, {
      repeat: 'daily',
      seriesId: 's',
      ...extra
    })

  it('goes by the id, whatever else has changed', () => {
    const before = at('x', '12-17T09:00', '12-17T10:00')
    const moved = at('x', '12-18T09:00', '12-18T10:00', { repeat: 'weekly' })
    assert.equal(isSameEvent(before, moved), true)
    assert.equal(isSameEvent(before, at('y', '12-17T09:00', '12-17T10:00')), false)
    assert.equal(isSameEvent(occurrence(2, 17), occurrence(2, 18)), true, 'moved by a day')
  })

  it('goes by the time of an occurrence once its event repeats in another way', () => {
    const now = occurrence(1, 17, { repeat: 'weekly' })
    assert.equal(isSameEvent(occurrence(2, 17), now), true)
    assert.equal(isSameEvent(occurrence(1, 16), now), false, 'its id stands for another one now')
    assert.equal(isSameEvent(occurrence(2, 17), occurrence(3, 17, { seriesId: 'other' })), false)
  })

  it('tells one own rule from another, however long they go on', () => {
    const by = (repeatRule: CalendarEventDTO['repeatRule']): Partial<CalendarEventDTO> => ({
      repeat: 'custom',
      repeatRule
    })
    const everyOther = by({ every: 'daily', interval: 2 })
    const ended = by({ every: 'daily', interval: 2, until: '2027-06-30' })
    const onDays = by({ every: 'weekly', days: ['mon', 'thu'] })
    assert.equal(isSameEvent(occurrence(1, 16, everyOther), occurrence(1, 17, onDays)), false)
    assert.equal(isSameEvent(occurrence(1, 16, everyOther), occurrence(1, 17, ended)), true)
  })

  it('goes by the time alone when an occurrence has lost its id', () => {
    const gone = occurrence(2, 17, { id: '' })
    assert.equal(isSameEvent(gone, occurrence(2, 17)), true)
    assert.equal(isSameEvent(gone, occurrence(2, 18)), false)
    assert.equal(isSameEvent(gone, occurrence(3, 18, { id: '' })), false, 'no id in common')
  })

  it('keeps an occurrence apart from the event itself, unless that happens once by now', () => {
    const itself = at('s', '12-17T09:00', '12-17T10:00', { repeat: 'daily' })
    assert.equal(isSameEvent(itself, occurrence(0, 17)), false)
    const left = at('s', '12-17T09:00', '12-17T10:00')
    assert.equal(isSameEvent(left, occurrence(0, 17)), true)
    assert.equal(isSameEvent(left, occurrence(1, 18)), false)
  })
})
