/** The form and the card of an event with everything Google Calendar has, in the built app. Run by workspace-smoke.ts. */
import assert from 'node:assert/strict'
import type { CalendarEventDTO, UpdateEventInput } from '../../src/shared/backend'
import type { Messages } from '../../src/shared/i18n'
import { en } from '../../src/shared/i18n/en'
import { vi } from '../../src/shared/i18n/vi'
import { zh } from '../../src/shared/i18n/zh'
import { PALETTES, paletteVars, type PaletteId } from '../../src/renderer/src/look/palettes'
import type { ElectronApp } from './electronApp'
import { shownTexts } from './legibility'
import {
  button,
  choose,
  click,
  element,
  field,
  fill,
  hasText,
  pressKey,
  setInput,
  settled,
  viewport
} from './page'
import type { Stub } from './stubBackend'

const TZ = 'Asia/Bangkok'
const DAY = 24 * 3_600_000
const t = vi.editor
const form = element('dialog[open] .event-editor')

/** A day so many days from now, on the calendar of Bangkok. */
const dayFromNow = (days: number): string =>
  new Date(Date.now() + 7 * 3_600_000 + days * DAY).toISOString().slice(0, 10)
/** The next Wednesday after tomorrow. */
const wednesday = ((): string => {
  for (let days = 2; ; days++) {
    const day = dayFromNow(days)
    if (new Date(`${day}T00:00:00Z`).getUTCDay() === 3) return day
  }
})()
const plus = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)
const at = (day: string, time: string): CalendarEventDTO['start'] => ({
  dateTime: `${day}T${time}:00+07:00`,
  timeZone: TZ
})

const MEETING = 'Họp dự án Sao Mai'
/** An occurrence of a weekly meeting in Google Calendar that Lan has invited the user to. */
const meeting = (week = 0): CalendarEventDTO => {
  const day = plus(wednesday, week * 7)
  return {
    id: `meet_${day.replaceAll('-', '')}T020000Z`,
    seriesId: 'meet',
    summary: MEETING,
    description: 'Xem lại tiến độ tuần này\nvà chốt việc tuần sau.',
    location: 'Phòng 402, tầng 4',
    start: at(day, '09:00'),
    end: at(day, '10:30'),
    allDay: false,
    status: 'confirmed',
    provider: 'google',
    htmlLink: 'https://www.google.com/calendar/event?eid=abc',
    reminders: [30],
    emailReminders: [1440],
    repeat: 'custom',
    repeatRule: {
      every: 'weekly',
      interval: 2,
      days: ['mon', 'wed'],
      until: plus(wednesday, 196)
    },
    visibility: 'private',
    guests: [
      { email: 'lan@example.com', name: 'Nguyễn Thị Lan', response: 'yes', organizer: true },
      { email: 'nam@example.com', name: 'Trần Văn Nam', response: 'maybe' },
      { email: 'binh.mot.dia.chi.rat.dai.de.thu@example.com', response: 'no' },
      { email: 'chi@example.com', name: 'Chi', response: 'none' },
      { email: 'dung@example.com', response: 'none' }
    ],
    myResponse: 'none',
    meetUrl: 'https://meet.google.com/abc-defg-hij',
    color: 'grape'
  }
}

/** A control by what a screen reader calls it. */
const named = (name: string): string => element(`dialog [aria-label="${name}"]`)
const [startDate, startTime] = [named(t.times.startDate), named(t.times.startTime)]
const [endDate, endTime] = [named(t.times.endDate), named(t.times.endTime)]

/** What sticks out of the form, or is cut: boxes at its sides, and controls too narrow for what they show. */
const TOO_WIDE = `(() => {
  const dialog = document.querySelector('dialog[open]')
  const body = dialog.querySelector('.dialog-body')
  const { left, right } = body.getBoundingClientRect()
  /** How wide a control would be by itself, with only what it shows now. */
  const natural = (el) => {
    const copy = el.cloneNode(true)
    if (el.matches('select')) [...copy.options].filter((_, i) => i !== el.selectedIndex).forEach(o => o.remove())
    copy.style.cssText = 'position:absolute;visibility:hidden;width:auto;min-width:0;flex:none'
    el.parentElement.append(copy)
    const { width } = copy.getBoundingClientRect()
    copy.remove()
    return width
  }
  const out = [...body.querySelectorAll('*')].filter(el => {
    const box = el.getBoundingClientRect()
    if (!box.width || el.matches('.sr-only, option, svg *')) return false
    if (el.matches('select, input[type=date], input[type=time]') && natural(el) > box.width + 1) return true
    return box.left < left - 1 || box.right > right + 1 ||
      (el.matches('button, label, .editor-line, .editor-reminder, .editor-rule-body, .editor-times') && el.scrollWidth > el.clientWidth + 1)
  })
  return out.map(el => el.outerHTML.slice(0, 160)).concat(
    document.documentElement.scrollWidth > innerWidth ? ['the page scrolls sideways'] : [],
    body.scrollWidth > body.clientWidth ? ['the form scrolls sideways'] : [],
    dialog.scrollHeight > dialog.clientHeight ? ['the dialog scrolls, not only the form'] : []
  )
})()`

export async function smokeEventForm(
  app: ElectronApp,
  stub: Stub,
  shot: (name: string) => Promise<void>
): Promise<void> {
  const scrollTo = async (target: string): Promise<void> => {
    await app.evaluate(`${target}.scrollIntoView({ block: 'start', behavior: 'instant' })`)
  }
  const value = (target: string): Promise<string> => app.evaluate(`${target}.value`)
  const save = async (): Promise<void> => {
    await click(app, button(t.save, 'dialog'), 'save')
    await app.waitFor(`!${form}`, 'the form closes')
  }
  const refused = async (target: string, reason: string): Promise<void> => {
    await click(app, button(t.save, 'dialog'), 'save')
    await app.waitFor(hasText(reason), reason)
    assert.equal(await app.evaluate(`document.activeElement === ${target}`), true, reason)
    assert.equal(await app.evaluate(`${target}.getAttribute('aria-invalid')`), 'true')
  }
  const shown = await app.evaluate<number>(`document.querySelectorAll('.event-card').length`)
  const card = (n: number): string => `document.querySelectorAll('.event-card')[${shown + n}]`
  const pencil = (n: number): string => `${card(n)}.querySelector('.event-card-edit')`
  /** Brings a card to the top of the chat, and waits until the page is at rest. */
  const showCard = async (n: number): Promise<void> => {
    await settled(app)
    await app.evaluate(`(async () => {
      const rest = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      await rest()
      const feed = document.querySelector('.chat-feed')
      feed.scrollTop += ${card(n)}.getBoundingClientRect().top - feed.getBoundingClientRect().top - 8
      await rest()
    })()`)
  }
  const open = async (n: number): Promise<void> => {
    await showCard(n)
    await click(app, pencil(n), `card ${n}`, false)
    await app.waitFor(form, 'the form')
    await settled(app)
  }
  const theme = async (to: 'light' | 'dark'): Promise<void> => {
    await app.evaluate(`document.documentElement.dataset.theme = '${to}'`)
  }
  const patches: { id: string; patch: UpdateEventInput }[] = []

  // ── The card ──
  stub.google = 'on'
  stub.events = [meeting(0), meeting(2)]
  const ask = 'Xem các buổi họp dự án'
  stub.answers[ask] = { message: 'Có 2 buổi.', intent: 'LIST_EVENTS', events: stub.events }
  await app.typeCommand(ask)
  await app.waitFor(card(1), 'the meeting')
  const text = await app.evaluate<string>(`${card(0)}.innerText`)
  const until = plus(wednesday, 196).split('-').reverse().join('/')
  for (const said of [
    `2 tuần một lần vào Th 2, Th 4, đến ${until}`,
    'Email 1 ngày trước',
    'Riêng tư',
    'Bạn chưa trả lời lời mời',
    'Nguyễn Thị Lan',
    '+2',
    'Vào Google Meet'
  ])
    assert.ok(text.includes(said), `${said}\n---\n${text}`)
  assert.equal(
    await app.evaluate(`${card(0)}.querySelector('.event-card-call').href`),
    'https://meet.google.com/abc-defg-hij'
  )
  for (const to of ['light', 'dark'] as const) {
    await theme(to)
    for (const [width, height] of [
      [1180, 820],
      [420, 820]
    ] as const) {
      await viewport(app, width, height)
      await showCard(0)
      assert.equal(await app.evaluate('document.documentElement.scrollWidth <= innerWidth'), true)
      await shot(`09-card-${to}-${width}`)
    }
  }

  // ── How the form looks ──
  const speak = async (from: Messages, to: 'vi' | 'en' | 'zh'): Promise<void> => {
    await viewport(app, 960, 720)
    await click(app, button(from.header.settings, '.app-header'), 'the settings')
    await click(app, button(from.settings.tabs.general, '.settings-tabs'), 'their first tab')
    await choose(app, field(from.settings.general.language), to)
    await app.waitFor(`document.documentElement.lang === '${to}'`, `the app in ${to}`)
    await pressKey(app, 'Escape')
    await app.waitFor(`!${element('dialog[open]')}`, 'the settings closed')
  }
  let spoken: Messages = vi
  for (const [lang, messages] of [
    ['vi', vi],
    ['en', en],
    ['zh', zh]
  ] as const) {
    if (messages !== spoken) await speak(spoken, lang)
    spoken = messages
    const { editor: words } = messages
    for (const to of lang === 'vi' ? (['light', 'dark'] as const) : (['light'] as const)) {
      await theme(to)
      for (const [width, height] of [
        [1180, 900],
        [500, 700],
        [420, 900],
        [400, 700],
        [360, 560]
      ] as const) {
        await viewport(app, width, height)
        await open(0)
        const name = `10-form-${lang}-${to}-${width}`
        await shot(`${name}-top`)
        await click(app, `${form}.querySelector('.editor-rule > summary')`, 'the own rule')
        await app.waitFor(`${form}.querySelector('.editor-rule').open`, 'the own rule is open')
        await scrollTo(field(words.repeat))
        assert.deepEqual(await app.evaluate(TOO_WIDE), [], `${name}: until`)
        await shot(`${name}-rule`)
        await choose(app, named(words.rule.unit), 'monthly')
        await choose(app, field(words.rule.end), 'count')
        assert.deepEqual(await app.evaluate(TOO_WIDE), [], `${name}: times`)
        await shot(`${name}-rule-monthly`)
        await scrollTo(field(words.guests.label))
        await shot(`${name}-guests`)
        await scrollTo(field(words.description))
        await shot(`${name}-end`)
        await pressKey(app, 'Escape')
        await app.waitFor(`!${form}`, 'the form closed')
      }
    }
  }
  await speak(spoken, 'vi')

  // ── In every colour: the texts can be read ──
  const legible = async (scope: string, state: string): Promise<void> => {
    const texts = await shownTexts(app, scope)
    assert.ok(texts.length > 5, state)
    assert.deepEqual(
      texts.filter(({ ratio }) => ratio < 4.45),
      [],
      state
    )
  }
  const colours = async (palette: PaletteId): Promise<void> => {
    const vars = JSON.stringify(Object.entries(paletteVars(PALETTES[palette])))
    await app.evaluate(
      `${vars}.forEach(([name, value]) => document.documentElement.style.setProperty(name, value))`
    )
  }
  for (const to of ['dark', 'light'] as const) {
    await theme(to)
    for (const palette of Object.keys(PALETTES) as PaletteId[]) {
      await colours(palette)
      await showCard(0)
      await legible('.chat-feed', `the card in ${palette}, ${to}`)
      await open(0)
      await click(app, `${form}.querySelector('.editor-rule > summary')`, 'the own rule')
      await fill(app, field(t.rule.every), '0')
      await click(app, button(t.save, 'dialog'), 'save')
      await app.waitFor(hasText(t.rule.range(99)), 'a problem')
      await legible('dialog[open]', `the repetition in ${palette}, ${to}`)
      await scrollTo(field(t.guests.notify))
      await legible('dialog[open]', `the guests in ${palette}, ${to}`)
      await pressKey(app, 'Escape')
      await app.waitFor(`!${form}`, 'the form closed')
    }
  }
  await colours('jade')

  // ── With the keyboard: whatever has the focus can be seen ──
  await open(0)
  await click(app, `${form}.querySelector('.editor-rule > summary')`, 'the own rule')
  await app.waitFor(`${form}.querySelector('.editor-rule').open`, 'the own rule is open')
  const stops: string[] = []
  await app.evaluate(`document.querySelector('dialog[open] .dialog-close').focus()`)
  for (let i = 0; i < 80; i++) {
    const stop = await app.evaluate<string>(`(() => {
      const el = document.activeElement
      const name = el.getAttribute('aria-label') || el.labels?.[0]?.innerText.trim() || el.innerText?.trim().slice(0, 50) || el.tagName
      const box = el.getBoundingClientRect()
      const footer = document.querySelector('dialog[open] .editor-footer').getBoundingClientRect()
      const hidden = !el.closest('.editor-footer') && box.bottom > footer.top + 1 ? ' HIDDEN BY THE BUTTONS' : ''
      return (el.type ?? el.tagName) + ' ' + name + hidden
    })()`)
    if (stops.length && stop === stops[0]) break
    if (stops.at(-1) !== stop) stops.push(stop)
    await pressKey(app, 'Tab')
  }
  assert.deepEqual(
    stops.filter((stop) => stop.endsWith('HIDDEN BY THE BUTTONS')),
    []
  )
  await pressKey(app, 'Escape')
  await app.waitFor(`!${form}`, 'the form closed')

  // ── The times ──
  stub.patchEvent = (id, patch) => {
    patches.push({ id, patch })
    return meeting(0)
  }
  await open(0)
  assert.deepEqual(
    [await value(startDate), await value(startTime), await value(endDate), await value(endTime)],
    [wednesday, '09:00', wednesday, '10:30']
  )
  // Typed like a user does, digit by digit: the end goes along, whatever was shown in between.
  await app.evaluate(`${startTime}.focus()`)
  for (const key of '1430') await app.cdp('Input.dispatchKeyEvent', { type: 'char', text: key })
  const typed = await value(startTime)
  assert.match(typed, /^(?:14|02):30$/)
  assert.equal(await value(endTime), typed === '14:30' ? '16:00' : '04:00')
  await setInput(app, startTime, '14:30')
  assert.equal(await value(endTime), '16:00')
  await setInput(app, startDate, plus(wednesday, 1))
  assert.equal(await value(endDate), plus(wednesday, 1))
  await app.waitFor(hasText('14:30 – 16:00'), 'the line that says it')
  await setInput(app, endTime, '13:00')
  await refused(endDate, t.times.order)
  await shot('11-form-order')
  await setInput(app, endTime, '15:00')
  await app.waitFor(`!${hasText(t.times.order)}`, 'solved')
  await setInput(app, startDate, '')
  await refused(startDate, t.times.missing)
  await setInput(app, startDate, plus(wednesday, 1))
  await click(app, field(vi.event.allDay), 'all day')
  await app.waitFor(`!${startTime}`, 'no hours')
  await shot('11-form-all-day')
  await click(app, field(vi.event.allDay), 'hours again')
  await app.waitFor(`${startTime}?.value === '14:30'`, 'the hours are back')
  await save()
  assert.deepEqual(patches.at(-1), {
    id: meeting(0).id,
    patch: {
      start: at(plus(wednesday, 1), '14:30').dateTime,
      end: at(plus(wednesday, 1), '15:00').dateTime
    }
  })

  // ── The repetition ──
  await open(0)
  const summary = `${form}.querySelector('.editor-rule > summary')`
  const words = (): Promise<string> => app.evaluate(`${summary}.innerText`)
  assert.equal(await words(), `2 tuần một lần vào Th 2, Th 4, đến ${until}`)
  assert.equal(await app.evaluate(`${form}.querySelector('.editor-rule').open`), false, 'closed')
  await app.evaluate(`${field(t.repeat)}.focus()`)
  await pressKey(app, 'Tab')
  assert.equal(await app.evaluate(`document.activeElement === ${summary}`), true)
  await pressKey(app, 'Enter')
  await app.waitFor(`${form}.querySelector('.editor-rule').open`, 'opened with the keyboard')
  await fill(app, field(t.rule.every), '3')
  await click(app, field(vi.event.weekdays.fri), 'Friday')
  await choose(app, field(t.rule.end), 'count')
  await fill(app, named(t.rule.count), '12')
  assert.equal(await words(), '3 tuần một lần vào Th 2, Th 4, Th 6, 12 lần')
  assert.equal(await app.evaluate(`${field(t.scopes.occurrence)}.disabled`), true)
  assert.equal(await app.evaluate(`${field(t.scopes.series)}.checked`), true)
  await scrollTo(field(t.repeat))
  await shot('12-form-rule')
  await fill(app, field(t.rule.every), '0')
  await click(app, summary, 'folded away')
  await app.waitFor(`!${form}.querySelector('.editor-rule').open`, 'closed again')
  await refused(field(t.rule.every), t.rule.range(99))
  // It cannot be folded away again as long as it is wrong.
  await click(app, summary, 'folded away once more')
  await refused(field(t.rule.every), t.rule.range(99))
  await shot('12-form-rule-problem')
  await fill(app, field(t.rule.every), '3')
  await click(app, field(t.scopes.following), 'this and later ones')
  await save()
  assert.deepEqual(patches.at(-1)?.patch, {
    repeat: { every: 'weekly', interval: 3, days: ['mon', 'wed', 'fri'], count: 12 },
    scope: 'following'
  })

  await open(0)
  await choose(app, field(t.repeat), 'own')
  await choose(app, named(t.rule.unit), 'monthly')
  const inMonth = field(t.rule.inMonth)
  const offered = await app.evaluate<string[]>(`[...${inMonth}.options].map(o => o.innerText)`)
  assert.equal(offered[0], `Vào ngày ${Number(wednesday.slice(8))}`)
  assert.ok(
    offered.slice(1).every((one) => one.startsWith('Vào thứ Tư ')),
    offered.join()
  )
  await choose(app, inMonth, await app.evaluate(`${inMonth}.options[1].value`))
  await scrollTo(field(t.repeat))
  await shot('12-form-rule-monthly')
  await choose(app, field(t.repeat), 'workdays')
  await app.waitFor(`!${form}.querySelector('.editor-rule')`, 'a simple one needs no more')
  await save()
  assert.deepEqual(patches.at(-1)?.patch, {
    repeat: { every: 'weekly', days: ['mon', 'tue', 'wed', 'thu', 'fri'] },
    scope: 'series'
  })

  // ── Guests, the video call, the answer, the notifications ──
  await open(0)
  const guest = field(t.guests.label)
  const guests = `[...${form}.querySelectorAll('.editor-guests li')].map(li => li.querySelector('.guest-name-text').innerText)`
  assert.equal(
    await app.evaluate(`!!${button(t.guests.remove('Nguyễn Thị Lan'), 'dialog')}`),
    false
  )
  await click(app, guest, 'the guests')
  await app.cdp('Input.insertText', { text: 'Giang@example.com' })
  await app.cdp('Input.insertText', { text: ',' })
  await app.waitFor(`${guests}.includes('giang@example.com')`, 'a comma adds it')
  await app.cdp('Input.insertText', { text: 'hoa@example' })
  await pressKey(app, 'Enter')
  await app.waitFor(hasText(t.guests.invalid), 'not an address')
  assert.equal(await value(guest), 'hoa@example', 'what was typed stays')
  await shot('13-form-guest-problem')
  await app.cdp('Input.insertText', { text: '.com' })
  await app.waitFor(`!${hasText(t.guests.invalid)}`, 'typing goes on')
  await pressKey(app, 'Enter')
  await app.waitFor(`${guests}.includes('hoa@example.com')`, 'Enter adds it')
  assert.equal(await app.evaluate(`!!${form}`), true, 'and does not save the form')
  assert.equal(
    await app.evaluate(`(() => {
      const list = document.querySelector('.editor-guests').getBoundingClientRect()
      const added = document.querySelector('.editor-guests').lastElementChild.getBoundingClientRect()
      return added.top >= list.top && added.bottom <= list.bottom + 1
    })()`),
    true,
    'the new guest is in view'
  )
  await click(app, button(t.guests.remove('Chi'), 'dialog'), 'without Chi')
  assert.equal(await app.evaluate(`document.activeElement === ${guest}`), true)
  assert.equal(await app.evaluate(`${field(t.guests.notify)}.checked`), false, 'off until wanted')
  await click(app, field(t.guests.notify), 'tell them')
  await shot('13-form-guests')
  await click(app, button(t.meet.remove, 'dialog'), 'no call')
  assert.equal(
    await app.evaluate(`document.activeElement === ${button(t.meet.add, 'dialog')}`),
    true,
    'the focus goes to the other button'
  )
  await click(app, field(t.answers.maybe), 'perhaps')
  await choose(app, named(t.reminderWay(2)), 'popup')
  await choose(app, field(t.visibility), 'default')
  await scrollTo(button(t.meet.add, 'dialog'))
  await shot('13-form-answer')
  await save()
  assert.deepEqual(patches.at(-1)?.patch, {
    meet: false,
    addGuests: ['giang@example.com', 'hoa@example.com'],
    removeGuests: ['chi@example.com'],
    response: 'maybe',
    reminders: [30, 1440],
    emailReminders: [],
    visibility: null,
    notifyGuests: true
  })

  // ── All of them move: every card goes along ──
  const moved = (week: number): CalendarEventDTO => {
    const day = plus(wednesday, week * 7 + 1)
    return {
      ...meeting(week),
      id: `meet_${day.replaceAll('-', '')}T030000Z`,
      start: at(day, '10:00'),
      end: at(day, '11:30'),
      repeatRule: { ...meeting().repeatRule!, days: ['tue', 'thu'] }
    }
  }
  stub.patchEvent = (id, patch) => {
    patches.push({ id, patch })
    stub.events = [moved(0), moved(2)]
    return moved(0)
  }
  let release = (): void => undefined
  await open(0)
  await setInput(app, startDate, plus(wednesday, 1))
  await setInput(app, startTime, '10:00')
  await click(app, field(t.scopes.series), 'all of them')
  stub.hold = new Promise((done) => (release = done))
  await save()
  assert.equal(patches.at(-1)?.patch.scope, 'series')
  const day = (week: number): string =>
    plus(wednesday, week * 7 + 1)
      .split('-')
      .reverse()
      .join('/')
  const says = (n: number, week: number): string =>
    `${card(n)}.innerText.includes('10:00 – 11:30') && ${card(n)}.innerText.includes('${day(week)}')`
  await app.waitFor(`${says(0, 0)} && ${says(1, 2)}`, 'both cards at once')
  assert.equal(await app.evaluate(`!!${pencil(1)}`), false, 'its new id is not known yet')
  release()
  stub.hold = undefined
  await app.waitFor(`!!${pencil(1)}`, 'the calendar was read again')
  assert.ok((await app.evaluate<string>(`${card(1)}.innerText`)).includes('Th 3, Th 5'))
  await showCard(0)
  await shot('14-chat-moved')
  stub.events = []
  stub.google = 'off'
}
