import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { EVENT_COLORS, type CalendarEventDTO, type EventGuest } from '../src/shared/backend'
import { setLang } from '../src/shared/i18n'
import {
  eventColorHex,
  eventColorName,
  eventStyle,
  isEventColor
} from '../src/renderer/src/utils/eventColors'
import {
  canAddReminder,
  eventForm,
  eventPatch,
  formProblem,
  hasGuests,
  rowMinutes,
  scopeChoice,
  withReminderMode,
  type EventForm,
  type ReminderRow
} from '../src/renderer/src/utils/eventDetails'
import { eventWhen } from '../src/renderer/src/utils/eventFormat'
import { startingAt, withAllDay, type EventTimes } from '../src/renderer/src/utils/eventTimes'
import type { RuleForm } from '../src/renderer/src/utils/repeatRules'
import {
  cleanReminders,
  emailsText,
  reminderMinutes,
  reminderText,
  remindersText,
  splitReminder
} from '../src/renderer/src/utils/reminders'

const TZ = 'Asia/Ho_Chi_Minh'
const event = (extra: Partial<CalendarEventDTO> = {}): CalendarEventDTO => ({
  id: 'e1',
  summary: 'Họp nhóm',
  start: { dateTime: '2026-12-16T10:00:00+07:00', timeZone: TZ },
  end: { dateTime: '2026-12-16T11:00:00+07:00', timeZone: TZ },
  allDay: false,
  status: 'confirmed',
  provider: 'google',
  ...extra
})
const popup = (amount: string, unit: ReminderRow['unit']): ReminderRow => ({
  way: 'popup',
  amount,
  unit
})
const lan: EventGuest = { email: 'lan@example.com', name: 'Lan', response: 'yes' }
const nam: EventGuest = { email: 'nam@example.com', response: 'none' }

const TIMES: EventTimes = {
  allDay: false,
  startDate: '2026-12-16',
  startTime: '10:00',
  endDate: '2026-12-16',
  endTime: '11:00'
}
/** The event of these tests, starting at another time and as long as before. */
const at = (date: string, time = '10:00'): Partial<EventForm> => ({
  times: startingAt(TIMES, { date, time })
})

/** Every week, as an own rule starts. */
const OWN: RuleForm = {
  every: 'weekly',
  interval: '1',
  days: [],
  inMonth: 'date',
  end: 'never',
  until: '',
  count: '10'
}

afterEach(() => setLang('vi'))

describe('event colours', () => {
  it('knows the eleven colours of Google Calendar, each with its own hex and name', () => {
    assert.equal(EVENT_COLORS.length, 11)
    for (const lang of ['vi', 'en', 'zh'] as const) {
      setLang(lang)
      assert.equal(new Set(EVENT_COLORS.map(eventColorName)).size, 11, lang)
    }
    assert.equal(new Set(EVENT_COLORS.map(eventColorHex)).size, 11)
    assert.equal(eventColorHex('peacock'), '#039be5')
    setLang('vi')
    assert.equal(eventColorName('tomato'), 'Đỏ')
  })

  it('treats no tag, and one it does not know, as the colour of the calendar', () => {
    for (const none of [undefined, null, '', 'red', 'toString', 4]) {
      assert.equal(isEventColor(none), false)
      assert.equal(eventColorHex(none), null)
      assert.equal(eventColorName(none), null)
      assert.equal(eventStyle(none), undefined)
    }
    assert.deepEqual(eventStyle('grape'), { '--event': '#8e24aa' })
  })
})

describe('notifications', () => {
  it('splits minutes into the largest unit that leaves nothing over, and back', () => {
    for (const [minutes, amount, unit] of [
      [0, 0, 'minutes'],
      [30, 30, 'minutes'],
      [60, 1, 'hours'],
      [90, 90, 'minutes'],
      [120, 2, 'hours'],
      [1440, 1, 'days'],
      [2880, 2, 'days'],
      [10_080, 1, 'weeks'],
      [40_320, 4, 'weeks']
    ] as const) {
      assert.deepEqual(splitReminder(minutes), { amount, unit })
      assert.equal(reminderMinutes({ amount, unit }), minutes)
    }
  })

  it('says them in each language', () => {
    assert.equal(reminderText(30), '30 phút trước')
    assert.equal(reminderText(0), 'Đúng giờ bắt đầu')
    assert.equal(remindersText([1440, 30]), '30 phút trước, 1 ngày trước')
    assert.equal(remindersText([]), 'Không nhắc')
    setLang('en')
    assert.equal(reminderText(60), '1 hour before')
    assert.equal(reminderText(2880), '2 days before')
    setLang('zh')
    assert.equal(reminderText(30), '提前 30 分钟')
  })

  it('names e-mails, which Google Calendar sends', () => {
    assert.equal(emailsText([1440]), 'Email 1 ngày trước')
    assert.equal(emailsText([1440, 30]), 'Email 30 phút trước, 1 ngày trước')
    assert.equal(emailsText([0]), 'Email đúng giờ bắt đầu')
    setLang('en')
    assert.equal(emailsText([1440]), 'Email 1 day before')
  })

  it('keeps at most five valid ones, each once, the nearest first', () => {
    assert.deepEqual(cleanReminders([60, 30, 60, -1, 1.5, 99_999, null, '5']), [30, 60])
    assert.deepEqual(cleanReminders([6, 5, 4, 3, 2, 1]), [1, 2, 3, 4, 5])
  })
})

describe('eventForm', () => {
  it('shows an event without details as the calendar treats it', () => {
    assert.deepEqual(eventForm(event()), {
      summary: 'Họp nhóm',
      times: TIMES,
      repeat: 'none',
      rule: null,
      location: '',
      meet: false,
      guests: [],
      guestText: '',
      notifyGuests: false,
      answer: null,
      reminderMode: 'default',
      reminders: [],
      showAs: 'busy',
      visibility: 'default',
      color: 'default',
      description: '',
      scope: 'occurrence'
    })
  })

  it('shows every detail of an event', () => {
    const form = eventForm(
      event({
        location: 'Phòng 402',
        description: 'Mang laptop\nvà sạc',
        reminders: [1440, 30],
        emailReminders: [2880],
        repeat: 'weekly',
        color: 'banana',
        showAs: 'free',
        visibility: 'private',
        guests: [lan, nam],
        myResponse: 'maybe',
        meetUrl: 'https://meet.google.com/abc-defg-hij'
      })
    )
    assert.deepEqual(form, {
      summary: 'Họp nhóm',
      times: TIMES,
      repeat: 'weekly',
      rule: null,
      location: 'Phòng 402',
      meet: true,
      guests: [lan, nam],
      guestText: '',
      notifyGuests: false,
      answer: 'maybe',
      reminderMode: 'custom',
      reminders: [
        popup('30', 'minutes'),
        popup('1', 'days'),
        { ...popup('2', 'days'), way: 'email' }
      ],
      showAs: 'free',
      visibility: 'private',
      color: 'banana',
      description: 'Mang laptop\nvà sạc',
      scope: 'occurrence'
    })
  })

  it('tells no notification, e-mails alone and the default of the calendar apart', () => {
    const mode = (extra: Partial<CalendarEventDTO>): string => eventForm(event(extra)).reminderMode
    assert.equal(mode({}), 'default')
    assert.equal(mode({ reminders: [] }), 'none')
    assert.equal(mode({ reminders: [], emailReminders: [60] }), 'custom')
    assert.equal(mode({ emailReminders: [60] }), 'custom')
  })

  it('has no answer yet to an invitation that was not answered', () => {
    assert.equal(eventForm(event({ myResponse: 'none' })).answer, null)
    assert.equal(eventForm(event({ myResponse: 'no' })).answer, 'no')
  })

  it('starts own notifications with one, 30 minutes before, and keeps typed ones', () => {
    const own = withReminderMode(eventForm(event()), 'custom')
    assert.deepEqual(own.reminders, [popup('30', 'minutes')])
    const typed = { ...own, reminders: [popup('2', 'hours')] }
    const back = withReminderMode(withReminderMode(typed, 'none'), 'custom')
    assert.deepEqual(back.reminders, typed.reminders)
    assert.equal(canAddReminder(own), true)
    assert.equal(canAddReminder(eventForm(event({ reminders: [1, 2, 3, 4, 5] }))), false)
    const both = eventForm(event({ reminders: [1, 2, 3], emailReminders: [1, 2] }))
    assert.equal(canAddReminder(both), false, 'e-mails count too')
  })
})

describe('repeating events', () => {
  const choice = (of: CalendarEventDTO, change: Partial<EventForm> = {}): string | null => {
    const found = scopeChoice(of, { ...eventForm(of), ...change })
    return found && `${found.scope} of ${found.possible.join(', ')}`
  }
  const ALL = 'occurrence, following, series'
  const occurrences = [
    event({ id: 'abc_20261216T030000Z', seriesId: 'abc', repeat: 'weekly' }),
    event({ id: 'uuid_3', seriesId: 'uuid', repeat: 'weekly', provider: 'local' }),
    // As in a reply from before the calendar named the series.
    event({ id: 'uuid_3', repeat: 'weekly', provider: 'local' })
  ]

  it('changes only the occurrence at hand unless the user wants more of them', () => {
    for (const occurrence of occurrences) {
      assert.equal(choice(occurrence), `occurrence of ${ALL}`)
      for (const scope of ['following', 'series'] as const)
        assert.equal(choice(occurrence, { scope, color: 'grape' }), `${scope} of ${ALL}`)
    }
  })

  it('does not give one occurrence another repetition, and gives the choice back with the old one', () => {
    const others: Partial<EventForm>[] = [
      { repeat: 'daily' },
      { repeat: 'none' },
      { repeat: 'own', rule: { ...OWN, interval: '2' } }
    ]
    for (const occurrence of occurrences) {
      for (const other of others) {
        assert.equal(choice(occurrence, other), 'series of following, series')
        const later = { ...other, scope: 'following' } as const
        assert.equal(choice(occurrence, later), 'following of following, series')
      }
      assert.equal(choice(occurrence, { repeat: 'weekly' }), `occurrence of ${ALL}`)
      // An own rule that says no more than the old one is none.
      assert.equal(choice(occurrence, { repeat: 'own', rule: OWN }), `occurrence of ${ALL}`)
    }
  })

  it('does not cut a series in two whose rule it does not know', () => {
    const unknown = { ...occurrences[0], repeat: 'custom' as const }
    assert.equal(choice(unknown), 'occurrence of occurrence, series')
    assert.equal(choice(unknown, { scope: 'following' }), 'series of occurrence, series')
    // With a new rule it can.
    assert.equal(choice(unknown, { repeat: 'daily' }), 'series of following, series')
  })

  it('has nothing to choose for the event itself and for one that happens once', () => {
    for (const of of [event({ repeat: 'weekly' }), event({ repeat: 'custom' }), event()]) {
      assert.equal(choice(of), null)
      assert.equal(choice(of, { repeat: 'daily' }), null)
    }
  })
})

describe('formProblem', () => {
  const problem = (change: Partial<EventForm>, of = event()): string | null =>
    formProblem(of, { ...eventForm(of), ...change })
  const withRows = (...amounts: string[]): Partial<EventForm> => ({
    reminderMode: 'custom',
    reminders: amounts.map((amount) => popup(amount, 'weeks'))
  })

  it('wants a title', () => {
    assert.equal(problem({}), null)
    assert.equal(problem({ summary: '  ' }), 'name')
  })

  it('wants a start, and an end after it', () => {
    const times = (change: Partial<EventTimes>): Partial<EventForm> => ({
      times: { ...TIMES, ...change }
    })
    assert.equal(problem(times({ endTime: '09:00' })), 'order')
    assert.equal(problem(times({ endTime: '10:00' })), 'order')
    assert.equal(problem(times({ startDate: '' })), 'time')
    assert.equal(problem(times({ endTime: '' })), 'time')
    assert.equal(problem(times({ allDay: true, endTime: '' })), null)
  })

  it('wants no other day for several occurrences that cannot go there together', () => {
    const one = { id: 'abc_20261216T030000Z', seriesId: 'abc' }
    const unknown = event({ ...one, repeat: 'custom' })
    const day = { scope: 'series', ...at('2026-12-17') } as const
    assert.equal(problem(day, unknown), 'day')
    assert.equal(problem({ ...day, scope: 'occurrence' }, unknown), null)
    assert.equal(problem({ scope: 'series', ...at('2026-12-16', '11:00') }, unknown), null)
    assert.equal(problem({ ...day, repeat: 'weekly' }, unknown), null, 'by a new rule they can')
    assert.equal(problem(day, event({ ...one, repeat: 'weekly' })), null)
    // The event itself stands for all of them.
    assert.equal(problem(at('2026-12-17'), event({ repeat: 'custom' })), 'day')
    assert.equal(problem(at('2026-12-17'), event()), null)
  })

  it('does not mind times and a repetition that were there before', () => {
    const broken = event({ end: { dateTime: '2026-12-16T10:00:00+07:00', timeZone: TZ } })
    assert.equal(problem({ summary: 'Họp' }, broken), null)
    const over = { every: 'weekly', until: '2026-12-01' } as const
    assert.equal(problem({ summary: 'Họp' }, event({ repeat: 'weekly', repeatRule: over })), null)
  })

  it('wants an own rule the calendar can keep', () => {
    const own = (change: object): Partial<EventForm> => ({
      repeat: 'own',
      rule: { ...OWN, ...change }
    })
    assert.equal(problem(own({ interval: '2' })), null)
    assert.equal(problem(own({ interval: '0' })), 'interval')
    assert.equal(problem(own({ end: 'count', count: '' })), 'count')
    assert.equal(problem(own({ end: 'until', until: '2026-12-15' })), 'until')
    // The last day is told from where the event comes to start.
    const moved = { ...own({ end: 'until', until: '2026-12-20' }), ...at('2026-12-21') }
    assert.equal(problem(moved), 'until')
  })

  it('wants addresses for guests, and not too many at once', () => {
    assert.equal(problem({ guestText: 'lan@example.com, ' }), null)
    assert.equal(problem({ guestText: 'lan@example' }), 'guest')
    const many = (count: number): string =>
      Array.from({ length: count }, (_, i) => `guest${i}@example.com`).join()
    assert.equal(problem({ guestText: many(50) }), null)
    assert.equal(problem({ guestText: many(51) }), 'guests')
    assert.equal(problem({ guestText: many(50) }, event({ guests: [lan] })), null)
  })

  it('wants whole notifications of at most four weeks', () => {
    assert.equal(problem(withRows('4', '0')), null)
    for (const bad of ['', '5', '-1', '1.5', 'x', '1e3'])
      assert.equal(problem(withRows(bad)), 'reminder', bad)
    assert.equal(rowMinutes(popup(' 2 ', 'hours')), 120)
  })

  it('does not mind rows that are not used', () => {
    assert.equal(problem({ ...withRows('x'), reminderMode: 'none' }), null)
  })

  it('tells the first one from the top of the form', () => {
    const all: Partial<EventForm> = {
      summary: '',
      times: { ...TIMES, endTime: '09:00' },
      repeat: 'own',
      rule: { ...OWN, interval: '0' },
      guestText: 'lan',
      ...withRows('x')
    }
    const told: (string | null)[] = []
    for (const solved of [
      {},
      { summary: 'Họp' },
      { times: TIMES },
      { repeat: 'none' },
      { guestText: '' },
      { reminderMode: 'none' }
    ] as const) {
      Object.assign(all, solved)
      told.push(problem(all))
    }
    assert.deepEqual(told, ['name', 'order', 'interval', 'guest', 'reminder', null])
  })
})

describe('eventPatch', () => {
  const full = event({
    location: 'Phòng 402',
    description: 'Mang laptop',
    reminders: [30, 1440],
    emailReminders: [2880],
    repeat: 'weekly',
    color: 'banana',
    showAs: 'free',
    visibility: 'public',
    guests: [lan, nam],
    myResponse: 'none',
    meetUrl: 'https://meet.google.com/abc-defg-hij'
  })
  const occurrence = { ...full, id: 'abc_20261216T030000Z', seriesId: 'abc' }
  const changed = (of: CalendarEventDTO, change: Partial<EventForm>): unknown =>
    eventPatch(of, { ...eventForm(of), ...change })

  it('is empty when nothing was changed', () => {
    assert.deepEqual(changed(event(), {}), {})
    assert.deepEqual(changed(full, {}), {})
    assert.deepEqual(changed(event({ reminders: [1440, 30] }), {}), {})
    assert.deepEqual(changed(event({ showAs: 'busy' }), {}), {})
  })

  it('holds only what was changed', () => {
    assert.deepEqual(changed(event(), { location: '  Phòng 5 ' }), { location: 'Phòng 5' })
    assert.deepEqual(changed(full, { summary: ' Họp tuần ' }), { summary: 'Họp tuần' })
    assert.deepEqual(changed(event(), { color: 'grape', repeat: 'daily', showAs: 'free' }), {
      color: 'grape',
      repeat: 'daily',
      showAs: 'free'
    })
    assert.deepEqual(changed(event(), { description: 'a\n\n b ' }), { description: 'a\n\n b ' })
  })

  it('sends null to take a detail away', () => {
    assert.deepEqual(
      changed(full, {
        location: ' ',
        description: '\n ',
        reminderMode: 'default',
        repeat: 'none',
        color: 'default',
        showAs: 'busy',
        visibility: 'default'
      }),
      {
        location: null,
        description: null,
        reminders: null,
        repeat: null,
        color: null,
        showAs: 'busy',
        visibility: null
      }
    )
  })

  describe('times', () => {
    const move = (change: Partial<EventForm>, of = event()): unknown => changed(of, change)

    it('sends both ends of a moved event, with the offset of its time zone', () => {
      assert.deepEqual(move(at('2026-12-18')), {
        start: '2026-12-18T10:00:00+07:00',
        end: '2026-12-18T11:00:00+07:00'
      })
      const timeZone = 'America/New_York'
      const abroad = event({
        start: { dateTime: '2026-03-06T10:00:00-05:00', timeZone },
        end: { dateTime: '2026-03-06T11:00:00-05:00', timeZone }
      })
      // From Friday to Monday; the clocks are set forward in between.
      const times = startingAt(eventForm(abroad).times, { date: '2026-03-09', time: '10:00' })
      assert.deepEqual(move({ times }, abroad), {
        start: '2026-03-09T10:00:00-04:00',
        end: '2026-03-09T11:00:00-04:00'
      })
    })

    it('sends the end alone when only that is another one', () => {
      assert.deepEqual(move({ times: { ...TIMES, endTime: '12:30' } }), {
        end: '2026-12-16T12:30:00+07:00'
      })
    })

    it('sends days for an event that is on all day, whose end is exclusive', () => {
      const allDay = move({ times: withAllDay(TIMES, true) })
      assert.deepEqual(allDay, { start: '2026-12-16', end: '2026-12-17', allDay: true })
      const trip = event({
        allDay: true,
        start: { date: '2026-12-16', dateTime: '2026-12-16T00:00:00+07:00', timeZone: TZ },
        end: { date: '2026-12-18', dateTime: '2026-12-18T00:00:00+07:00', timeZone: TZ }
      })
      const { times } = eventForm(trip)
      assert.deepEqual(move({}, trip), {})
      assert.deepEqual(move({ times: { ...times, endDate: '2026-12-20' } }, trip), {
        end: '2026-12-21',
        allDay: true
      })
      assert.deepEqual(move({ times: withAllDay(times, false) }, trip), {
        start: '2026-12-16T09:00:00+07:00',
        end: '2026-12-17T10:00:00+07:00',
        allDay: false
      })
    })

    it('leaves alone what was changed and put back', () => {
      assert.deepEqual(move({ times: withAllDay(withAllDay(TIMES, true), false) }), {})
      const late = { ...TIMES, endDate: '2026-12-17', endTime: '00:30' }
      assert.deepEqual(move({ times: startingAt(late, { date: '2026-12-16', time: '10:00' }) }), {
        end: '2026-12-17T00:30:00+07:00'
      })
    })
  })

  describe('a repetition', () => {
    const asked = (change: Partial<EventForm>, of = event()): unknown =>
      (changed(of, change) as { repeat?: unknown }).repeat

    it('is one word when that says it all, else the whole rule', () => {
      assert.equal(asked({ repeat: 'monthly' }), 'monthly')
      assert.equal(asked({ repeat: 'own', rule: { ...OWN, every: 'yearly' } }), 'yearly')
      assert.deepEqual(asked({ repeat: 'workdays' }), {
        every: 'weekly',
        days: ['mon', 'tue', 'wed', 'thu', 'fri']
      })
      const rule: RuleForm = { ...OWN, interval: '2', days: ['mon', 'wed'] }
      assert.deepEqual(
        asked({ repeat: 'own', rule: { ...rule, end: 'until', until: '2027-06-30' } }),
        { every: 'weekly', interval: 2, days: ['mon', 'wed'], until: '2027-06-30' }
      )
      const monthly: RuleForm = { ...OWN, every: 'monthly', inMonth: 'week' }
      assert.deepEqual(asked({ repeat: 'own', rule: { ...monthly, end: 'count', count: '5' } }), {
        every: 'monthly',
        days: ['wed'],
        week: 3,
        count: 5
      })
    })

    it('goes by the day the event comes to start on', () => {
      const monthly: RuleForm = { ...OWN, every: 'monthly', inMonth: 'week' }
      assert.deepEqual(asked({ ...at('2026-12-21'), repeat: 'own', rule: monthly }), {
        every: 'monthly',
        days: ['mon'],
        week: 3
      })
    })

    it('is not sent again for an event that keeps it and is moved', () => {
      const days = { every: 'weekly', days: ['mon', 'wed'] } as const
      const twice = event({ repeat: 'custom', repeatRule: { ...days, days: [...days.days] } })
      assert.equal(asked(at('2026-12-17'), twice), undefined)
      assert.equal(asked(at('2026-12-17'), event({ repeat: 'weekly' })), undefined)
    })
  })

  it('sends a video call to add, or to take away', () => {
    assert.deepEqual(changed(event(), { meet: true }), { meet: true })
    assert.deepEqual(changed(full, { meet: false }), { meet: false })
  })

  it('sends the guests that came and went, also one who is only typed yet', () => {
    const binh: EventGuest = { email: 'binh@example.com', response: 'none' }
    assert.deepEqual(changed(full, { guests: [lan, binh], guestText: 'Chi <CHI@example.com>' }), {
      addGuests: ['binh@example.com', 'chi@example.com'],
      removeGuests: ['nam@example.com']
    })
    assert.deepEqual(changed(full, { guestText: 'LAN@example.com' }), {})
    assert.deepEqual(changed(full, { guests: [nam, lan] }), {})
  })

  it('has the guests told only when that is asked for, and only about a change', () => {
    const notifyGuests = true
    assert.deepEqual(changed(full, { notifyGuests }), {})
    assert.deepEqual(changed(full, { notifyGuests, location: 'A' }), {
      notifyGuests,
      location: 'A'
    })
    assert.deepEqual(changed(full, { notifyGuests, guests: [] }), {
      notifyGuests,
      removeGuests: ['lan@example.com', 'nam@example.com']
    })
    // Everybody who was ticked for was taken off again.
    assert.deepEqual(changed(event(), { notifyGuests, location: 'A' }), { location: 'A' })
    assert.equal(hasGuests(event(), { ...eventForm(event()), guestText: 'lan@' }), false)
    assert.equal(hasGuests(event(), { ...eventForm(event()), guestText: 'lan@example.com' }), true)
  })

  it('sends an answer to an invitation', () => {
    assert.deepEqual(changed(full, { answer: 'yes' }), { response: 'yes' })
    assert.deepEqual(changed(event({ myResponse: 'yes' }), { answer: 'yes' }), {})
    assert.deepEqual(changed(event({ myResponse: 'yes' }), { answer: 'no' }), { response: 'no' })
  })

  it('tells "no notification" from "the default of the calendar"', () => {
    assert.deepEqual(changed(event(), { reminderMode: 'none' }), { reminders: [] })
    assert.deepEqual(changed(event({ reminders: [] }), { reminderMode: 'default' }), {
      reminders: null
    })
  })

  it('sends notifications in minutes, each once', () => {
    assert.deepEqual(
      changed(event(), {
        reminderMode: 'custom',
        reminders: [popup('1', 'hours'), popup('60', 'minutes'), popup('10', 'minutes')]
      }),
      { reminders: [10, 60] }
    )
  })

  it('sends pop-ups and e-mails apart, and only the kind that was changed', () => {
    const email = (amount: string, unit: ReminderRow['unit']): ReminderRow => ({
      ...popup(amount, unit),
      way: 'email'
    })
    const [half, day, two] = eventForm(full).reminders
    assert.deepEqual(changed(full, { reminders: [half, day, email('1', 'days')] }), {
      emailReminders: [1440]
    })
    assert.deepEqual(changed(full, { reminders: [half, two] }), { reminders: [30] })
    assert.deepEqual(changed(full, { reminders: [half, day] }), { emailReminders: [] })
    assert.deepEqual(changed(full, { reminders: [two, day, half] }), {}, 'in any order')
    assert.deepEqual(changed(full, { reminderMode: 'none' }), { reminders: [], emailReminders: [] })
    // An e-mail takes the place of what the calendar does by itself.
    const alone = { reminderMode: 'custom', reminders: [email('1', 'days')] } as const
    assert.deepEqual(changed(event(), { ...alone, reminders: [...alone.reminders] }), {
      reminders: [],
      emailReminders: [1440]
    })
  })

  it('says when more than the occurrence at hand is meant, and only then', () => {
    const [all, later] = [{ scope: 'series' }, { scope: 'following' }] as const
    assert.deepEqual(changed(occurrence, { color: 'grape' }), { color: 'grape' })
    assert.deepEqual(changed(occurrence, { ...all, color: 'grape' }), { ...all, color: 'grape' })
    assert.deepEqual(changed(occurrence, { ...later, ...at('2026-12-18') }), {
      ...later,
      start: '2026-12-18T10:00:00+07:00',
      end: '2026-12-18T11:00:00+07:00'
    })
    assert.deepEqual(changed(occurrence, { repeat: 'daily' }), { ...all, repeat: 'daily' })
    assert.deepEqual(changed(occurrence, { repeat: 'none' }), { ...all, repeat: null })
    assert.deepEqual(changed(occurrence, { ...later, repeat: 'none' }), { ...later, repeat: null })
    // The event itself, or one that happens once, has no occurrence to tell apart.
    assert.deepEqual(changed(full, { ...all, color: 'grape' }), { color: 'grape' })
    assert.deepEqual(changed(event(), { ...all, repeat: 'daily' }), { repeat: 'daily' })
  })

  it('is empty when only the choice was changed', () => {
    assert.deepEqual(changed(occurrence, { scope: 'series' }), {})
    assert.deepEqual(changed(occurrence, { scope: 'following', notifyGuests: true }), {})
  })

  it('never sends a repeat rule the app cannot express', () => {
    const custom = event({ repeat: 'custom' })
    assert.equal(eventForm(custom).repeat, 'custom')
    assert.deepEqual(changed(custom, { location: 'A' }), { location: 'A' })
  })
})

describe('eventWhen', () => {
  /** Runtimes shorten the weekday as "Th 4" or "Thứ 4". */
  const when = (of: CalendarEventDTO): { time: string; day: string } => {
    const { time, day } = eventWhen(of)
    return { time, day: day.replaceAll('Thứ ', 'Th ') }
  }

  it('gives the hours and the day apart', () => {
    assert.deepEqual(when(event()), { time: '10:00 – 11:00', day: 'Th 4, 16/12/2026' })
    setLang('en')
    assert.deepEqual(eventWhen(event()), { time: '10:00 – 11:00', day: 'Wed, 16 Dec 2026' })
  })

  it('names both days of an event that ends on another one', () => {
    const late = event({ end: { dateTime: '2026-12-17T01:00:00+07:00', timeZone: TZ } })
    assert.equal(when(late).day, 'Th 4, 16/12/2026 → Th 5, 17/12/2026')
  })

  it('shows the last day of an all-day event, whose end is exclusive', () => {
    const allDay = (last: string): CalendarEventDTO =>
      event({
        allDay: true,
        start: { date: '2026-12-16', dateTime: '2026-12-16T00:00:00+07:00', timeZone: TZ },
        end: { date: last, dateTime: `${last}T00:00:00+07:00`, timeZone: TZ }
      })
    assert.deepEqual(when(allDay('2026-12-17')), { time: 'Cả ngày', day: 'Th 4, 16/12/2026' })
    assert.equal(when(allDay('2026-12-19')).day, 'Th 4, 16/12/2026 → Th 6, 18/12/2026')
  })
})
