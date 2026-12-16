import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type {
  CalendarEventDTO,
  EventGuest,
  RepeatRule,
  UpdateEventInput
} from '../src/shared/backend'
import {
  afterReading,
  afterSave,
  eventSave,
  type EventSave
} from '../src/renderer/src/utils/eventSave'

const TZ = 'Asia/Ho_Chi_Minh'
/** An event on a day of December 2026, from 6 to 7. */
const on = (day: number, id: string, extra: Partial<CalendarEventDTO> = {}): CalendarEventDTO => ({
  id,
  summary: 'Tập gym',
  start: { dateTime: `2026-12-${day}T06:00:00+07:00`, timeZone: TZ },
  end: { dateTime: `2026-12-${day}T07:00:00+07:00`, timeZone: TZ },
  allDay: false,
  status: 'confirmed',
  provider: 'local',
  ...extra
})
/** The series `s`: every day from Monday the 14th, in the app's own calendar. */
const daily = (day: number, extra: Partial<CalendarEventDTO> = {}): CalendarEventDTO =>
  on(day, `s_${day - 14}`, { repeat: 'daily', seriesId: 's', ...extra })
/** The same one in Google Calendar, which names an occurrence after its time. */
const google = (day: number, extra: Partial<CalendarEventDTO> = {}): CalendarEventDTO =>
  on(day, `g_202612${day - 1}T230000Z`, {
    provider: 'google',
    repeat: 'daily',
    seriesId: 'g',
    ...extra
  })
/** The repeating event itself, as it is answered when it was just made. */
const whole = on(14, 's', { repeat: 'daily' })
const other = on(17, 'x', { summary: 'Họp' })

const NOW = Date.parse('2026-12-16T10:30:00+07:00')

/** The cards of the chat after a save, before and after the calendar was read again. */
function chat(
  cards: CalendarEventDTO[],
  save: EventSave,
  events: CalendarEventDTO[] | null,
  now = NOW
): { saved: CalendarEventDTO[]; read: CalendarEventDTO[] } {
  const saved = cards.map((card) => afterSave(card, save) ?? card)
  return { saved, read: saved.map((card) => afterReading(card, save, events, now)) }
}
const days = (events: readonly (CalendarEventDTO | null)[]): (string | null)[] =>
  events.map((event) => event && `${event.start.dateTime.slice(8, 10)} ${event.id}`)
const places = (events: readonly CalendarEventDTO[]): (string | undefined)[] =>
  events.map((event) => event.location)

/** The hours of December 2026 in Hanoi, as the calendar writes them. */
const hour = (day: number, clock: string): CalendarEventDTO['start'] => ({
  dateTime: `2026-12-${day}T${clock}:00+07:00`,
  timeZone: TZ
})
const moved = (
  event: CalendarEventDTO,
  day: number,
  [from, to]: readonly [string, string],
  extra: Partial<CalendarEventDTO> = {}
): CalendarEventDTO => ({ ...event, start: hour(day, from), end: hour(day, to), ...extra })
/** "18 08:00-09:30 id" of each event. */
const when = (events: readonly (CalendarEventDTO | null)[]): (string | null)[] =>
  events.map((event) => {
    if (!event) return null
    const [start, end] = [event.start, event.end].map(({ dateTime }) => dateTime.slice(11, 16))
    return `${event.start.dateTime.slice(8, 10)} ${start}-${end} ${event.id}`
  })

describe('one occurrence changed alone', () => {
  const patch: UpdateEventInput = { location: 'Sân B' }

  it('leaves its series in the calendar of the app: only its own card changes', () => {
    const own = on(17, 'own', patch as Partial<CalendarEventDTO>)
    const save = eventSave(daily(17), patch, own)
    const { saved, read } = chat([daily(16), daily(17), whole, other], save, [
      own,
      other,
      daily(18),
      daily(14),
      daily(16)
    ])
    assert.deepEqual(saved, [daily(16), own, whole, other])
    assert.deepEqual(read, saved)
  })

  it('lets the next one stand for the event itself when the first one has left', () => {
    const own = on(14, 'own', patch as Partial<CalendarEventDTO>)
    const save = eventSave(daily(14), patch, own)
    const { saved, read } = chat([whole], save, [daily(16), own, daily(15)])
    assert.deepEqual(saved, [whole])
    assert.deepEqual(read, [daily(15)])
    // A first one from before the days that are read again may well be there.
    const later = Date.parse('2026-12-21T07:00:00+07:00')
    assert.deepEqual(chat([whole], save, [daily(15)], later).read, [whole])
    assert.deepEqual(chat([whole], save, [daily(15)], later - 1).read, [daily(15)])
  })

  it('stays one of the series in Google Calendar', () => {
    const itself = on(14, 'g', { provider: 'google', repeat: 'daily' })
    const now = google(14, patch as Partial<CalendarEventDTO>)
    const save = eventSave(google(14), patch, now)
    const { saved, read } = chat([google(14), google(15), itself], save, [now, google(15)])
    assert.deepEqual(saved, [now, google(15), itself])
    assert.deepEqual(read, saved)
  })
})

describe('every occurrence changed', () => {
  const before = daily(17, { location: 'Sân A', color: 'basil' })
  const after = daily(17, { color: 'grape' })
  const patch: UpdateEventInput = { location: null, color: 'grape', scope: 'series' }
  const save = eventSave(before, patch, after)

  it('gives all cards of the series the new details at once, each at its own time', () => {
    const cards = [daily(16, { location: 'Sân A', color: 'basil' }), before, whole, other]
    const { saved } = chat(cards, save, null)
    assert.deepEqual(days(saved), ['16 s_2', '17 s_3', '14 s', '17 x'])
    assert.deepEqual(
      saved.map((event) => event.color),
      ['grape', 'grape', 'grape', undefined]
    )
    assert.deepEqual(places(saved), [undefined, undefined, undefined, undefined])
    assert.equal(saved[2].seriesId, undefined, 'the event itself stays the event itself')
  })

  it('shows what the calendar has: one that was changed alone before may keep its own details', () => {
    const own = google(17, { location: 'Sân C' })
    const other = google(18, { location: 'Sân D' })
    const itself = on(14, 'g', { provider: 'google', repeat: 'daily' })
    const change = eventSave(own, { location: 'Sân B', scope: 'series' }, own)
    const { saved, read } = chat([own, other, google(19), itself], change, [
      google(14, { location: 'Sân B' }),
      own,
      other,
      google(19, { location: 'Sân B' })
    ])
    assert.deepEqual(places(saved), ['Sân C', 'Sân B', 'Sân B', 'Sân B'])
    assert.deepEqual(places(read), ['Sân C', 'Sân D', 'Sân B', 'Sân B'])
  })

  it('is what changing the event itself does', () => {
    const named = { ...whole, summary: 'Bơi' }
    const { saved } = chat([whole, daily(18)], eventSave(whole, { summary: 'Bơi' }, named), null)
    assert.deepEqual(saved, [named, daily(18, { summary: 'Bơi' })])
  })
})

describe('another repetition', () => {
  /** Weekly from Thursday the 17th on: that one was the fourth and is the first now. */
  const weekly = (day: number): CalendarEventDTO =>
    on(day, `s_${(day - 17) / 7}`, { repeat: 'weekly', seriesId: 's' })
  const patch: UpdateEventInput = { repeat: 'weekly', scope: 'series' }
  const save = eventSave(daily(17), patch, weekly(17))
  const cards = [daily(14), daily(17), daily(18), daily(24), whole, other]

  it('shows the occurrence under its new id, and says which others may be gone', () => {
    assert.deepEqual(days(cards.map((card) => afterSave(card, save))), [
      null,
      '17 s_0',
      null,
      null,
      '17 s_0',
      '17 x'
    ])
  })

  it('finds the ones that are left by their time, and takes the others their id', () => {
    const { read } = chat(cards, save, [weekly(17), other, weekly(24), weekly(31)])
    assert.deepEqual(days(read), ['14 ', '17 s_0', '18 ', '24 s_1', '17 s_0', '17 x'])
    assert.equal(read[3].repeat, 'weekly')
    // Back to every day: the 18th is there again.
    const back = eventSave(weekly(17), { repeat: 'daily', scope: 'series' }, daily(17))
    assert.deepEqual(days(chat([read[2]], back, [daily(18)]).read), ['18 s_4'])
  })

  it('can be set for the event itself, which is counted from its first occurrence', () => {
    const now = on(14, 's', { repeat: 'weekly' })
    const first = (day: number): CalendarEventDTO =>
      on(day, `s_${(day - 14) / 7}`, { repeat: 'weekly', seriesId: 's' })
    const { read } = chat(
      [whole, daily(14), daily(17)],
      eventSave(whole, { repeat: 'weekly' }, now),
      [first(14), first(21)]
    )
    assert.deepEqual(days(read), ['14 s', '14 s_0', '17 '])
    assert.equal(read[0], now)
  })

  it('can be none: the occurrence at hand is the one event left', () => {
    const left = on(17, 's')
    const { read } = chat(cards, eventSave(daily(17), { repeat: null, scope: 'series' }, left), [
      left,
      other
    ])
    assert.deepEqual(days(read), ['14 ', '17 s', '18 ', '24 ', '17 s', '17 x'])
    assert.deepEqual([read[1], read[4].repeat], [left, undefined])

    // Set for the event itself, the first occurrence is.
    const none = eventSave(whole, { repeat: null }, on(14, 's'))
    assert.deepEqual(days(chat(cards, none, [on(14, 's')]).read), [
      '14 s',
      '17 ',
      '18 ',
      '24 ',
      '14 s',
      '17 x'
    ])
  })

  it('keeps the saved event changeable when the calendar cannot be read again', () => {
    assert.deepEqual(days(chat(cards, save, null).read), [
      '14 ',
      '17 s_0',
      '18 ',
      '24 ',
      '17 s_0',
      '17 x'
    ])
  })

  it('does not take an old card for the event that has its id now', () => {
    const stale = daily(14)
    const change = eventSave(weekly(17), { color: 'grape' }, on(17, 'own', { color: 'grape' }))
    const { saved, read } = chat([stale], change, [weekly(24)])
    assert.deepEqual([saved, read], [[stale], [stale]])
  })

  it('can start with an event that happened once', () => {
    const once = on(17, 'x')
    const now = on(17, 'x', { repeat: 'weekly' })
    const change = eventSave(once, { repeat: 'weekly' }, now)
    const first = on(17, 'x_0', { repeat: 'weekly', seriesId: 'x' })
    assert.deepEqual(chat([once, daily(17)], change, [first]).read, [now, daily(17)])
  })
})

const EARLY = ['08:00', '09:30'] as const
const patchTo = (day: number, scope?: UpdateEventInput['scope']): UpdateEventInput => ({
  start: hour(day, '08:00').dateTime,
  end: hour(day, '09:30').dateTime,
  ...(scope ? { scope } : {})
})

describe('one occurrence moved alone', () => {
  it('leaves its series in the calendar of the app', () => {
    const own = moved(on(17, 'own'), 18, EARLY)
    const save = eventSave(daily(17), patchTo(18), own)
    const { saved, read } = chat([daily(16), daily(17), daily(18)], save, [
      daily(16),
      own,
      daily(18)
    ])
    assert.deepEqual(when(saved), [
      '16 06:00-07:00 s_2',
      '18 08:00-09:30 own',
      '18 06:00-07:00 s_4'
    ])
    assert.deepEqual(read, saved)
  })

  it('keeps its id in Google Calendar, also at the time of another one', () => {
    const now = moved(google(17), 18, ['06:00', '07:00'])
    const save = eventSave(google(17), { start: now.start.dateTime, end: now.end.dateTime }, now)
    const events = [google(16), google(18), now]
    const { saved, read } = chat([google(16), google(17), google(18)], save, events)
    assert.deepEqual(saved, [google(16), now, google(18)])
    assert.deepEqual(read, saved, 'the two at the same time are told apart by their ids')
  })
})

describe('every occurrence moved', () => {
  const cards = (of: (day: number) => CalendarEventDTO): CalendarEventDTO[] => [
    of(16),
    of(17),
    of(18)
  ]

  it('moves the others as far, and the calendar of the app keeps their ids', () => {
    const save = eventSave(daily(17), patchTo(18, 'series'), moved(daily(17), 18, EARLY))
    const there = (day: number): CalendarEventDTO => moved(daily(day), day + 1, EARLY)
    const shown = [...cards(daily), whole, other]
    const { saved, read } = chat(shown, save, [there(14), there(16), there(17), there(18), other])
    assert.deepEqual(when(saved), [
      '17 08:00-09:30 s_2',
      '18 08:00-09:30 s_3',
      '19 08:00-09:30 s_4',
      '15 08:00-09:30 s',
      '17 06:00-07:00 x'
    ])
    assert.deepEqual(when(read), when(saved))
    assert.deepEqual(when(chat(shown, save, null).read), when(saved), 'also without a new answer')
  })

  it('finds the new ids of Google Calendar by the new times', () => {
    const there = (day: number): CalendarEventDTO =>
      moved(google(day), day + 1, EARLY, { id: `g_202612${day + 1}T010000Z` })
    const save = eventSave(google(17), patchTo(18, 'series'), there(17))
    const { saved, read } = chat(cards(google), save, [there(16), there(17), there(18)])
    assert.deepEqual(when(saved), [
      '17 08:00-09:30 ',
      '18 08:00-09:30 g_20261218T010000Z',
      '19 08:00-09:30 '
    ])
    assert.deepEqual(when(read), [
      '17 08:00-09:30 g_20261217T010000Z',
      '18 08:00-09:30 g_20261218T010000Z',
      '19 08:00-09:30 g_20261219T010000Z'
    ])
    // One that is further ahead than the calendar was asked for is where it must be.
    const far = chat([google(31)], save, [there(17)]).read
    assert.deepEqual(far[0].start.dateTime, '2027-01-01T08:00:00+07:00')
  })

  it('tells a card from the saved one that is at its old time now', () => {
    const hours = ['06:00', '07:00'] as const
    const there = (day: number): CalendarEventDTO => ({ ...google(day + 1) })
    const patch = { start: hour(18, '06:00').dateTime, end: hour(18, '07:00').dateTime }
    const save = eventSave(google(17), { ...patch, scope: 'series' }, there(17))
    const { read } = chat(cards(google), save, [there(16), there(17), there(18)])
    assert.deepEqual(
      when(read),
      [17, 18, 19].map((day) => when([moved(google(day), day, hours)])[0])
    )
  })

  it('keeps the ids when only the end is another one', () => {
    const end = hour(17, '08:00')
    const save = eventSave(
      google(17),
      { end: end.dateTime, scope: 'series' },
      { ...google(17), end }
    )
    assert.deepEqual(when(cards(google).map((card) => afterSave(card, save))), [
      '16 06:00-08:00 g_20261215T230000Z',
      '17 06:00-08:00 g_20261216T230000Z',
      '18 06:00-08:00 g_20261217T230000Z'
    ])
  })

  it('makes all of them whole days', () => {
    const days = (day: number): Partial<CalendarEventDTO> => ({
      allDay: true,
      start: { ...hour(day, '00:00'), date: `2026-12-${day}` },
      end: { ...hour(day + 1, '00:00'), date: `2026-12-${day + 1}` }
    })
    const patch = { start: '2026-12-17', end: '2026-12-18', allDay: true, scope: 'series' } as const
    const save = eventSave(daily(17), patch, daily(17, days(17)))
    const [card] = chat([daily(16)], save, null).saved
    const { allDay, start, end } = card
    assert.deepEqual({ allDay, start, end }, days(16))
  })

  it('takes the weekdays of the rule along', () => {
    const rule = (...days: RepeatRule['days'] & object): Partial<CalendarEventDTO> => ({
      repeat: 'custom',
      repeatRule: { every: 'weekly', days }
    })
    const [old, next] = [rule('mon', 'thu'), rule('tue', 'fri')]
    const save = eventSave(daily(17, old), patchTo(18, 'series'), moved(daily(17, next), 18, EARLY))
    const [card] = chat([daily(21, old)], save, null).saved
    assert.deepEqual([when([card]), card.repeatRule], [['22 08:00-09:30 s_7'], next.repeatRule])
  })

  describe('by the month', () => {
    /** An event from 6 to 7 on a day of any month. */
    const at = (date: string, rule: RepeatRule, index: number): CalendarEventDTO => ({
      ...on(17, `s_${index}`, { seriesId: 's' }),
      repeat: Object.keys(rule).length === 1 ? rule.every : 'custom',
      repeatRule: rule,
      start: { dateTime: `${date}T06:00:00+07:00`, timeZone: TZ },
      end: { dateTime: `${date}T07:00:00+07:00`, timeZone: TZ }
    })
    const move = (
      [from, to]: readonly [string, string],
      [rule, next]: readonly [RepeatRule, RepeatRule],
      shown: string
    ): string => {
      const patch = {
        start: `${to}T06:00:00+07:00`,
        end: `${to}T07:00:00+07:00`,
        scope: 'series'
      } as const
      const save = eventSave(at(from, rule, 3), patch, at(to, next, 3))
      return chat([at(shown, rule, 5)], save, null).saved[0].start.dateTime.slice(0, 10)
    }

    it('keeps the same date of each month, also over the end of one', () => {
      const monthly = { every: 'monthly' } as const
      const same = [monthly, monthly] as const
      assert.equal(move(['2026-12-16', '2026-12-18'], same, '2027-02-16'), '2027-02-18')
      // From 30 January to 1 February: the one of 30 April goes to 1 May, not two days on.
      assert.equal(move(['2027-01-30', '2027-02-01'], same, '2027-04-30'), '2027-05-01')
      assert.equal(move(['2026-12-16', '2026-12-31'], same, '2027-02-16'), '2027-02-28')
      const yearly = { every: 'yearly' } as const
      assert.equal(move(['2026-12-31', '2027-01-01'], [yearly, yearly], '2028-12-31'), '2029-01-01')
    })

    it('keeps the same weekday of each month', () => {
      const third = (day: 'wed' | 'thu'): RepeatRule => ({ every: 'monthly', days: [day], week: 3 })
      const last = (day: 'wed' | 'thu'): RepeatRule => ({ every: 'monthly', days: [day], week: -1 })
      // The third Wednesday of January is the 20th, the third Thursday the 21st.
      const thirds = [third('wed'), third('thu')] as const
      assert.equal(move(['2026-12-16', '2026-12-17'], thirds, '2027-01-20'), '2027-01-21')
      // October 2026 begins on a Thursday: its third one is the 15th, before the third Wednesday.
      assert.equal(move(['2026-12-16', '2026-12-17'], thirds, '2026-10-21'), '2026-10-15')
      const lasts = [last('wed'), last('thu')] as const
      assert.equal(move(['2026-12-30', '2026-12-31'], lasts, '2027-01-27'), '2027-01-28')
    })
  })
})

describe('one occurrence and the later ones', () => {
  /** The series `t` goes on from the 17th; `s` ends the day before. */
  const later = (day: number, extra: Partial<CalendarEventDTO> = {}): CalendarEventDTO =>
    on(day, `t_${day - 17}`, { repeat: 'daily', seriesId: 't', ...extra })
  const ended = { repeatRule: { every: 'daily', until: '2026-12-16' } } as const
  const cards = [daily(16), daily(17), daily(18), whole, other]
  const earlier = [daily(14, ended), daily(16, ended)]

  it('gives the later ones the details, and finds them in their new series', () => {
    const patch: UpdateEventInput = { location: 'Sân B', scope: 'following' }
    const there = { location: 'Sân B' }
    const save = eventSave(daily(17), patch, later(17, there))
    const { saved, read } = chat(cards, save, [
      ...earlier,
      later(17, there),
      later(18, there),
      other
    ])
    assert.deepEqual(days(saved), ['16 s_2', '17 t_0', '18 ', '14 s', '17 x'])
    assert.deepEqual(places(saved), [undefined, 'Sân B', 'Sân B', undefined, undefined])
    assert.deepEqual(days(read), ['16 s_2', '17 t_0', '18 t_1', '14 s', '17 x'])
    // The others end now, and so does the event itself.
    assert.deepEqual(
      read.map((event) => event.repeatRule?.until),
      ['2026-12-16', undefined, undefined, '2026-12-16', undefined]
    )
  })

  it('moves the later ones', () => {
    const there = (day: number): CalendarEventDTO => moved(later(day), day + 1, EARLY)
    const save = eventSave(daily(17), patchTo(18, 'following'), there(17))
    const { saved, read } = chat(cards, save, [...earlier, there(17), there(18)])
    assert.deepEqual(when(saved), [
      '16 06:00-07:00 s_2',
      '18 08:00-09:30 t_0',
      '19 08:00-09:30 ',
      '14 06:00-07:00 s',
      '17 06:00-07:00 x'
    ])
    assert.deepEqual(when(read), [
      '16 06:00-07:00 s_2',
      '18 08:00-09:30 t_0',
      '19 08:00-09:30 t_1',
      '14 06:00-07:00 s',
      '17 06:00-07:00 x'
    ])
  })

  it('shows which of the later ones a new repetition has left', () => {
    const weekly = (day: number): CalendarEventDTO =>
      on(day, `t_${(day - 17) / 7}`, { repeat: 'weekly', seriesId: 't' })
    const save = eventSave(daily(17), { repeat: 'weekly', scope: 'following' }, weekly(17))
    const shown = [...cards, daily(24)]
    const { saved, read } = chat(shown, save, [...earlier, weekly(17), weekly(24)])
    assert.deepEqual(days(saved), ['16 s_2', '17 t_0', '18 s_4', '14 s', '17 x', '24 s_10'])
    assert.deepEqual(days(read), ['16 s_2', '17 t_0', '18 ', '14 s', '17 x', '24 t_1'])

    const none = eventSave(daily(17), { repeat: null, scope: 'following' }, on(17, 't'))
    assert.deepEqual(days(chat(shown, none, [...earlier, on(17, 't')]).read), [
      '16 s_2',
      '17 t',
      '18 ',
      '14 s',
      '17 x',
      '24 '
    ])
  })

  it('is the whole series when it is asked of the first one', () => {
    const patch: UpdateEventInput = { summary: 'Bơi', scope: 'following' }
    const save = eventSave(daily(14), patch, daily(14, { summary: 'Bơi' }))
    const { saved } = chat([daily(14), daily(16), whole], save, null)
    assert.deepEqual(days(saved), ['14 s_0', '16 s_2', '14 s'])
    assert.ok(saved.every((event) => event.summary === 'Bơi'))
  })
})

describe('what a change says about the other occurrences', () => {
  const lan: EventGuest = { email: 'lan@example.com', name: 'Lan', response: 'yes' }
  const nam: EventGuest = { email: 'nam@example.com', response: 'no' }
  const other = (patch: UpdateEventInput, after: Partial<CalendarEventDTO>): CalendarEventDTO => {
    const full = {
      reminders: [30],
      emailReminders: [1440],
      guests: [nam],
      meetUrl: 'https://meet.google.com/old',
      myResponse: 'none'
    } as const
    const now = { ...full, guests: [nam], reminders: [30], emailReminders: [1440] }
    const before = google(17, now)
    const save = eventSave(before, { ...patch, scope: 'series' }, { ...before, ...after })
    const [shown] = chat([google(18, now)], save, null).saved
    return shown
  }

  it('has the guests that came and went', () => {
    const { guests } = other(
      { addGuests: ['lan@example.com'], removeGuests: ['nam@example.com'] },
      { guests: [lan] }
    )
    assert.deepEqual(guests, [lan])
  })

  it('has the video call, the answer and who sees it', () => {
    const meetUrl = 'https://meet.google.com/new'
    assert.equal(other({ meet: true }, { meetUrl }).meetUrl, meetUrl)
    assert.equal(other({ meet: false }, { meetUrl: undefined }).meetUrl, undefined)
    assert.equal(other({ response: 'maybe' }, { myResponse: 'maybe' }).myResponse, 'maybe')
    assert.equal(other({ visibility: 'private' }, {}).visibility, 'private')
  })

  it('takes the e-mails away with the default of the calendar', () => {
    const { reminders, emailReminders } = other({ reminders: null }, {})
    assert.deepEqual([reminders, emailReminders], [undefined, undefined])
    assert.deepEqual(other({ emailReminders: [60] }, {}).reminders, [30])
  })
})

describe('eventSave', () => {
  it('puts the occurrence back where it was when the calendar answers with the event itself', () => {
    const answer = on(1, 'g', { provider: 'google', repeat: 'weekly', color: 'grape' })
    const patch: UpdateEventInput = { color: 'grape', repeat: 'weekly', scope: 'series' }
    const { after } = eventSave(google(17), patch, answer)
    assert.deepEqual(after, google(17, { repeat: 'weekly', color: 'grape' }))
  })

  it('knows where it is, but not its id, when Google Calendar has moved it', () => {
    const answer = on(1, 'g', { provider: 'google', repeat: 'daily' })
    const { after } = eventSave(google(17), patchTo(18, 'series'), answer)
    assert.deepEqual(when([after]), ['18 08:00-09:30 '])
    assert.equal(after.seriesId, 'g')
    // The next answer has it; a card that has lost its id for good is not taken for it.
    const there = moved(google(17), 18, EARLY, { id: 'g_20261218T010000Z' })
    const gone = { ...daily(14), id: '' }
    const { read } = chat(
      [google(17), gone],
      eventSave(google(17), patchTo(18, 'series'), answer),
      [there]
    )
    assert.deepEqual(read, [there, gone])
  })

  it('takes the times of a series that begins with the occurrence', () => {
    // It was asked to start on Friday the 18th, and repeats on Mondays.
    const rule = { every: 'weekly', days: ['mon'] } as const
    const answer = on(21, 'h', { provider: 'google', repeat: 'weekly' })
    const patch: UpdateEventInput = {
      ...patchTo(18, 'following'),
      repeat: { ...rule, days: [...rule.days] }
    }
    const { after } = eventSave(google(17), patch, answer)
    assert.deepEqual([days([after]), after.seriesId], [['21 '], 'h'])
  })

  it('leaves an occurrence alone that was gone before', () => {
    const gone = daily(18, { id: '' })
    const save = eventSave(daily(17), patchTo(18, 'series'), moved(daily(17), 18, EARLY))
    assert.deepEqual(chat([gone], save, [moved(daily(17), 18, EARLY)]).read, [gone])
  })

  it('takes any other answer as it is', () => {
    for (const [before, answer] of [
      [google(17), google(17)],
      [google(17), on(17, 'g')],
      [daily(17), on(17, 'own')],
      [whole, whole],
      [on(17, 'x'), on(17, 'x', { repeat: 'daily' })]
    ])
      assert.equal(eventSave(before, {}, answer).after, answer)
  })
})
