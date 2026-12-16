import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import type { CalendarEventDTO, RepeatRule } from '../src/shared/backend'
import { setLang } from '../src/shared/i18n'
import { addDays } from '../src/renderer/src/utils/eventTimes'
import {
  canMoveBy,
  dateInMonth,
  firstDay,
  monthChoices,
  repeatForm,
  repeatText,
  ruleOf,
  ruleProblem,
  ruleText,
  sameRepeat,
  tickedDays,
  wantedRule,
  weekdayInMonth,
  withDay,
  withEnd,
  withRepeat,
  type RepeatForm,
  type RuleForm
} from '../src/renderer/src/utils/repeatRules'

/** A Wednesday, the third one of its month. */
const WED = '2026-12-16'
const NONE: RepeatForm = { repeat: 'none', rule: null }

/** As the calendar answers it: `repeat` names the rule, `repeatRule` is there when that is not all. */
function repetition(rule: RepeatRule): Pick<CalendarEventDTO, 'repeat' | 'repeatRule'> {
  const { until, count, ...pattern } = rule
  const isPlain = Object.keys(pattern).length === 1
  const isAll = isPlain && until === undefined && count === undefined
  return { repeat: isPlain ? rule.every : 'custom', ...(isAll ? {} : { repeatRule: rule }) }
}
const own = (change: Partial<RuleForm> = {}): RepeatForm => {
  const { rule } = withRepeat(NONE, 'own')
  assert.ok(rule)
  return { repeat: 'own', rule: { ...rule, ...change } }
}

afterEach(() => setLang('vi'))

describe('a repetition in words', () => {
  const said = (rule: RepeatRule): string[] =>
    (['vi', 'en', 'zh'] as const).map((lang) => {
      setLang(lang)
      return ruleText(rule)
    })

  it('says the whole rule in each language', () => {
    assert.deepEqual(
      said({ every: 'weekly', interval: 2, days: ['mon', 'wed'], until: '2027-06-30' }),
      [
        '2 tuần một lần vào Th 2, Th 4, đến 30/06/2027',
        'Every 2 weeks on Mon, Wed, until 30 Jun 2027',
        '每 2 周的周一、周三，到 2027/06/30'
      ]
    )
    assert.deepEqual(said({ every: 'monthly', days: ['mon'], week: 1 }), [
      'Hàng tháng vào thứ Hai đầu tiên',
      'Monthly on the first Monday',
      '每月的第一个星期一'
    ])
    assert.deepEqual(said({ every: 'weekly', count: 10 }), [
      'Hàng tuần, 10 lần',
      'Weekly, 10 times',
      '每周，共 10 次'
    ])
    assert.deepEqual(said({ every: 'weekly', days: ['mon', 'tue', 'wed', 'thu', 'fri'] }), [
      'Các ngày trong tuần (T2 đến T6)',
      'Weekdays (Mon to Fri)',
      '工作日（周一至周五）'
    ])
  })

  it('counts in days, months and years too', () => {
    setLang('en')
    const weekend: RepeatRule = { every: 'weekly', days: ['sat', 'sun'] }
    for (const [rule, words] of [
      [{ every: 'daily' }, 'Daily'],
      [{ every: 'daily', interval: 3, count: 1 }, 'Every 3 days, once'],
      [{ every: 'monthly', interval: 2 }, 'Every 2 months'],
      [
        { every: 'monthly', interval: 2, days: ['fri'], week: -1 },
        'Every 2 months on the last Friday'
      ],
      [{ every: 'yearly', interval: 4 }, 'Every 4 years'],
      [weekend, 'Weekly on Sat, Sun'],
      [
        { every: 'weekly', interval: 2, days: ['mon', 'tue', 'wed', 'thu', 'fri'] },
        'Every 2 weeks on Mon, Tue, Wed, Thu, Fri'
      ]
    ] as const)
      assert.equal(ruleText(rule as RepeatRule), words)
  })

  it('is there for every event that repeats, also by a rule the app does not know', () => {
    assert.equal(repeatText({}), null)
    assert.equal(repeatText({ repeat: 'weekly' }), 'Hàng tuần')
    assert.equal(repeatText({ repeat: 'custom' }), 'Có lặp lại')
    const unknown = { repeat: 'toString', repeatRule: { every: 'hourly' } } as unknown
    assert.equal(repeatText(unknown as CalendarEventDTO), 'Có lặp lại')
    assert.equal(
      repeatText(repetition({ every: 'weekly', until: '2027-06-30' })),
      'Hàng tuần, đến 30/06/2027'
    )
    assert.equal(ruleOf({ repeat: 'custom' }), 'custom')
  })
})

describe('the repetition of a form', () => {
  /** Every rule an event can have, with the choice the form shows for it. */
  const RULES: [RepeatRule, RepeatForm['repeat']][] = [
    [{ every: 'daily' }, 'daily'],
    [{ every: 'weekly' }, 'weekly'],
    [{ every: 'monthly' }, 'monthly'],
    [{ every: 'yearly' }, 'yearly'],
    [{ every: 'weekly', days: ['mon', 'tue', 'wed', 'thu', 'fri'] }, 'workdays'],
    [{ every: 'weekly', until: '2027-06-30' }, 'own'],
    [{ every: 'daily', count: 3 }, 'own'],
    [{ every: 'weekly', interval: 2 }, 'own'],
    [{ every: 'weekly', days: ['mon', 'wed'] }, 'own'],
    [{ every: 'weekly', days: ['fri'] }, 'own'],
    [{ every: 'monthly', days: ['wed'], week: 3 }, 'own'],
    [{ every: 'weekly', days: ['mon', 'tue', 'wed', 'thu', 'fri'], count: 5 }, 'own'],
    [{ every: 'yearly', interval: 2, until: '2040-12-16' }, 'own']
  ]

  it('shows each rule, and asks for the same one again', () => {
    for (const [rule, choice] of RULES) {
      const form = repeatForm(repetition(rule), WED)
      assert.equal(form.repeat, choice, JSON.stringify(rule))
      assert.deepEqual(wantedRule(form, WED), rule)
      assert.equal(ruleProblem(form, WED), null)
      for (const [other] of RULES)
        assert.equal(sameRepeat(form, repeatForm(repetition(other), WED)), other === rule)
    }
    assert.deepEqual(repeatForm({}, WED), NONE)
    assert.equal(wantedRule(NONE, WED), null)
  })

  it('does not name the weekday the event starts on, which goes along with the start', () => {
    const named = repeatForm(repetition({ every: 'weekly', days: ['wed'] }), WED)
    assert.equal(named.repeat, 'weekly')
    const everyOther = repeatForm(repetition({ every: 'weekly', interval: 2, days: ['wed'] }), WED)
    assert.deepEqual(wantedRule(everyOther, '2026-12-18'), { every: 'weekly', interval: 2 })
  })

  it('keeps a rule it does not know apart from none', () => {
    const unknown = repeatForm({ repeat: 'custom' }, WED)
    assert.deepEqual(unknown, { repeat: 'custom', rule: null })
    assert.equal(sameRepeat(unknown, NONE), false)
    assert.equal(sameRepeat(unknown, repeatForm({ repeat: 'custom' }, WED)), true)
  })

  it('starts an own rule from what was chosen, every week when that was nothing', () => {
    const from = (repeat: RepeatForm['repeat']): RepeatRule | null =>
      wantedRule(withRepeat({ repeat, rule: null }, 'own'), WED)
    assert.deepEqual(from('none'), { every: 'weekly' })
    assert.deepEqual(from('monthly'), { every: 'monthly' })
    assert.deepEqual(from('workdays'), {
      every: 'weekly',
      days: ['mon', 'tue', 'wed', 'thu', 'fri']
    })
  })

  it('keeps the own rule while something else is chosen', () => {
    const rule = own({ interval: '3' })
    const back = withRepeat(withRepeat(rule, 'daily'), 'own')
    assert.deepEqual(back, rule)
  })

  it('ticks and unticks weekdays, but never the last one', () => {
    const start = own().rule as RuleForm
    assert.deepEqual(tickedDays(start, WED), ['wed'])
    const two = withDay(start, 'mon', WED)
    assert.deepEqual(two.days, ['mon', 'wed'])
    const monday = withDay(two, 'wed', WED)
    assert.deepEqual([monday.days, tickedDays(monday, WED)], [['mon'], ['mon']])
    assert.equal(withDay(monday, 'mon', WED), monday)
    assert.deepEqual(withDay(two, 'mon', WED).days, [], 'back to the day of the start')
    assert.equal(withDay(start, 'wed', WED), start)
  })

  it('offers what a date is in its month, and the last one only in the last week', () => {
    for (const [date, choices, week, last] of [
      ['2026-12-02', ['date', 'week'], 1, 1],
      ['2026-12-16', ['date', 'week'], 3, 3],
      ['2026-12-25', ['date', 'week', 'last'], 4, -1],
      ['2026-12-30', ['date', 'last'], -1, -1],
      ['2027-02-22', ['date', 'week', 'last'], 4, -1]
    ] as const) {
      assert.deepEqual(monthChoices(date), choices, date)
      const asked = (inMonth: RuleForm['inMonth']): unknown =>
        wantedRule(own({ every: 'monthly', inMonth }), date)?.week
      assert.deepEqual([asked('week'), asked('last'), asked('date')], [week, last, undefined], date)
    }
  })

  it('finds the same weekday in other months', () => {
    const third = { day: 'wed', week: 3 } as const
    assert.deepEqual(
      ['2026-12-01', '2026-10-31', '2027-02-10'].map((date) => dateInMonth(date, third)),
      ['2026-12-16', '2026-10-21', '2027-02-17']
    )
    const last = { day: 'wed', week: -1 } as const
    assert.deepEqual(
      ['2026-12-01', '2026-11-30', '2027-02-10'].map((date) => dateInMonth(date, last)),
      ['2026-12-30', '2026-11-25', '2027-02-24']
    )
    // Of every day of two years: what it is leads back to it.
    for (let date = '2027-01-01'; date < '2029-01-01'; date = addDays(date, 1))
      for (const on of ['week', 'last'] as const)
        assert.equal(dateInMonth(date, weekdayInMonth(date, on)), date, `${on} ${date}`)
  })

  it('knows which occurrences can go to another day together', () => {
    const can = (rule: RepeatRule, days: number): boolean => canMoveBy(days, repetition(rule))
    const weekend: RepeatRule = { every: 'weekly', days: ['sat', 'sun'] }
    assert.equal(can(weekend, 1), true)
    assert.equal(
      can({ ...weekend, interval: 2 }, 1),
      false,
      'the Monday would be in a week left out'
    )
    assert.equal(can({ ...weekend, interval: 2 }, -1), true)
    assert.equal(can({ ...weekend, interval: 2 }, 2), true, 'Monday and Tuesday')
    assert.equal(can({ every: 'weekly', interval: 2, days: ['mon', 'wed'] }, -1), false)
    assert.equal(can({ every: 'weekly', interval: 2 }, 5), true)
    assert.equal(can({ every: 'monthly', days: ['mon'], week: 1 }, 30), true)
    assert.equal(canMoveBy(1, { repeat: 'custom' }), false)
    assert.equal(canMoveBy(0, { repeat: 'custom' }), true)
    assert.equal(canMoveBy(1, {}), true)
  })

  it('sets a first end so that a few times are left, and keeps a chosen one', () => {
    const end = (change: Partial<RuleForm>, to: RuleForm['end'] = 'until'): RuleForm =>
      withEnd(own(change).rule as RuleForm, to, WED)
    assert.equal(end({}).until, '2027-03-16')
    assert.equal(end({ every: 'daily' }).until, '2027-01-16')
    assert.equal(end({ every: 'yearly' }).until, '2031-12-16')
    assert.equal(end({ until: '2027-01-01' }).until, '2027-01-01')
    assert.deepEqual(wantedRule({ repeat: 'own', rule: end({}, 'count') }, WED), {
      every: 'weekly',
      count: 10
    })
  })

  it('tells where the event goes when it does not start on one of its days', () => {
    assert.equal(firstDay({ every: 'weekly', days: ['mon', 'tue'] }, WED), '2026-12-21')
    assert.equal(firstDay({ every: 'weekly', days: ['mon', 'sun'] }, WED), '2026-12-20')
    assert.equal(firstDay({ every: 'weekly', days: ['mon', 'wed'] }, WED), null)
    assert.equal(firstDay({ every: 'weekly' }, WED), null)
    assert.equal(firstDay({ every: 'monthly', days: ['mon'], week: 1 }, WED), null)
    assert.equal(firstDay(null, WED), null)
  })
})

describe('ruleProblem', () => {
  const problem = (change: Partial<RuleForm>): string | null => ruleProblem(own(change), WED)

  it('wants numbers the calendar accepts', () => {
    for (const interval of ['1', '99', ' 2 ']) assert.equal(problem({ interval }), null, interval)
    for (const interval of ['', '0', '100', '1.5', '-1', 'x', '1e1'])
      assert.equal(problem({ interval }), 'interval', interval)
    for (const count of ['1', '730']) assert.equal(problem({ end: 'count', count }), null, count)
    for (const count of ['', '0', '731', 'x'])
      assert.equal(problem({ end: 'count', count }), 'count', count)
    assert.equal(problem({ count: '' }), null, 'not used')
  })

  it('wants a last day that is not before the first one', () => {
    const until = (last: string, days: RuleForm['days'] = []): string | null =>
      problem({ end: 'until', until: last, days })
    assert.equal(until(WED), null)
    assert.equal(until('2026-12-15'), 'until')
    assert.equal(until(''), 'until')
    assert.equal(until('0202-12-16'), 'until')
    // It begins on Monday the 21st.
    assert.equal(until('2026-12-20', ['mon']), 'until')
    assert.equal(until('2026-12-21', ['mon']), null)
  })

  it('does not mind what is not chosen', () => {
    assert.equal(ruleProblem({ ...own({ interval: '' }), repeat: 'daily' }, WED), null)
    assert.equal(ruleProblem(NONE, WED), null)
  })
})
