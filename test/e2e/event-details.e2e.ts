/**
 * The details of events, through the real app and a real voice-backend: the calendar beside the chat, the cards of an
 * answer, and the form that changes an event. Needs a display (skipped otherwise). Run: pnpm test:e2e
 * With E2E_SHOTS=<folder> it also saves pictures of the window at 1200 and 860 px, in both themes.
 */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, afterEach, before, describe, it } from 'node:test'
import { promisify } from 'node:util'
import { AGENDA_GROUPS, agendaGroupOf } from '../../src/renderer/src/utils/agenda'
import { eventColorHex } from '../../src/renderer/src/utils/eventColors'
import type { CalendarEventDTO } from '../../src/shared/backend'
import { vi } from '../../src/shared/i18n/vi'
import { startE2EBackend, type E2EBackend } from './backendHarness'
import { launchApp, type ElectronApp } from './electronApp'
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
  viewport
} from './page'

const APP_DIR = resolve(__dirname, '../..')
const SHOTS = process.env['E2E_SHOTS']
const hasDisplay =
  process.platform !== 'linux' || !!process.env['DISPLAY'] || !!process.env['WAYLAND_DISPLAY']

const HOUR = 3_600_000
const DAY = 24 * HOUR
/** A time of day, `days` from today, where the server of the harness puts its users (+07:00). */
const on = (days: number, clock: string): string =>
  `${new Date(Date.now() + 7 * HOUR + days * DAY).toISOString().slice(0, 10)}T${clock}:00+07:00`
const fromNow = (hours: number): string => new Date(Date.now() + hours * HOUR).toISOString()

const MEETING = 'Họp nhóm dự án voice calendar'
const GYM = 'Tập gym'
/** The names the tests give to one of its days, then to all of them. */
const GYM_ALONE = 'Tập gym với Bình'
const GYM_RENAMED = 'Tập gym buổi sáng'
const LUNCH = 'Ăn trưa với khách hàng'
const CALL = 'Gọi điện cho Alice'
const DEFENCE = 'Bảo vệ đồ án tốt nghiệp chuyên ngành công nghệ thông tin'
const DEFENCE_LATER = 'Bảo vệ đồ án, các buổi sau'
const STANDUP = 'Họp giao ban'
const DENTIST = 'Khám răng'
const REPORT = 'Nộp báo cáo tiến độ'

const EVENTS: Array<Partial<CalendarEventDTO> & { summary: string; from: string; to: string }> = [
  {
    summary: MEETING,
    from: fromNow(-0.5),
    to: fromNow(1),
    color: 'blueberry',
    location: 'Phòng 402, Toà nhà Bitexco',
    reminders: [10, 30],
    repeat: 'weekly',
    description: 'Chuẩn bị bản demo và số liệu đo được.\nMang theo laptop và bản in của báo cáo.'
  },
  {
    summary: GYM,
    from: on(1, '06:00'),
    to: on(1, '07:00'),
    color: 'basil',
    repeat: 'daily',
    reminders: [],
    showAs: 'free'
  },
  {
    summary: LUNCH,
    from: on(1, '12:00'),
    to: on(1, '13:00'),
    color: 'tangerine',
    location: 'Nhà hàng Ngon'
  },
  { summary: CALL, from: on(1, '15:00'), to: on(1, '15:30') },
  {
    summary: DEFENCE,
    from: on(3, '13:00'),
    to: on(3, '16:00'),
    color: 'tomato',
    reminders: [30, 60, 1440]
  },
  { summary: STANDUP, from: fromNow(-3), to: fromNow(-2), color: 'grape', location: 'Online' },
  { summary: DENTIST, from: on(-1, '08:00'), to: on(-1, '09:00'), color: 'peacock' },
  { summary: REPORT, from: on(-3, '09:00'), to: on(-3, '10:00') }
]

/** An event in the calendar beside the chat. */
const row = (title: string): string =>
  `[...document.querySelectorAll('.agenda-row')].find(r =>
    r.getClientRects().length && r.querySelector('.agenda-title').innerText === ${JSON.stringify(title)})`
/** The latest card of an event in the chat. */
const card = (title: string): string =>
  `[...document.querySelectorAll('.event-card')].findLast(c =>
    c.querySelector('.event-card-title').innerText === ${JSON.stringify(title)})`
const colorOf = (shown: string): string => `${shown}?.style.getPropertyValue('--event')`
const form = element('dialog[open] .event-editor')

describe(
  'event details (GUI)',
  { skip: hasDisplay ? false : 'no display', timeout: 300_000 },
  () => {
    let backend: E2EBackend
    let app: ElectronApp
    let token: string
    let failures = 0
    const ids = new Map<string, string>()
    const work = mkdtempSync(join(tmpdir(), 'vca-details-e2e-'))
    const email = `details-${randomUUID().slice(0, 8)}@example.com`

    /** The calendar as another device of the same user reads and changes it. */
    const server = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
      const res = await fetch(`${backend.apiUrl}/calendar${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(body ? { 'content-type': 'application/json' } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {})
      })
      const answer = await res.text()
      assert.ok(res.ok, `${method} ${path}: ${res.status} ${answer}`)
      return (answer ? JSON.parse(answer) : undefined) as T
    }

    /** The coming events as the server has them, earliest first. */
    const coming = async (): Promise<CalendarEventDTO[]> =>
      (await server<{ items: CalendarEventDTO[] }>('GET', '/events?maxResults=50')).items

    const ask = async (text: string): Promise<{ text: string; intent: string }> => {
      const answers = `document.querySelectorAll('.chat-message.assistant .intent-tag').length`
      const before = await app.evaluate<number>(answers)
      await app.typeCommand(text)
      await app.waitFor(`${answers} > ${before}`, `answer to "${text}"`)
      return app.lastAssistant()
    }
    /** What is coming up, through all of its groups, or what has just been. */
    const titles = (part: 'upcoming' | 'recent'): Promise<string[]> => {
      const sections =
        part === 'recent' ? '[data-group=recent]' : '[data-group]:not([data-group=recent])'
      return app.evaluate(
        `[...document.querySelectorAll('.agenda-panel section${sections} .agenda-title')].map(x => x.innerText)`
      )
    }
    const save = async (): Promise<void> => {
      await click(app, button(vi.editor.save, 'dialog'), 'save')
      await app.waitFor(`!${form}`, 'saved: the form closes')
    }
    const shoot = async (name: string): Promise<void> => {
      if (!SHOTS) return
      const theme = await app.evaluate<string>('document.documentElement.dataset.theme')
      for (const shown of ['light', 'dark']) {
        await app.evaluate(`document.documentElement.dataset.theme = '${shown}'`)
        for (const width of [1200, 860]) {
          await viewport(app, width, 900)
          await new Promise((r) => setTimeout(r, 500)) // colours and the chat's scrolling settle
          await app.screenshot(join(SHOTS, `${name}-${width}-${shown}.png`))
        }
      }
      await app.evaluate(`document.documentElement.dataset.theme = '${theme}'`)
      await viewport(app, 1200, 900)
    }

    before(async () => {
      if (SHOTS) mkdirSync(SHOTS, { recursive: true })
      await promisify(execFile)('npx', ['electron-vite', 'build'], {
        cwd: APP_DIR,
        timeout: 240_000
      })
      backend = await startE2EBackend()
      await backend.saveGeminiKey(email) // without it the microphone stays off
      token = (await backend.devLogin(email)).accessToken
      for (const { from, to, ...details } of EVENTS) {
        const made = await server<CalendarEventDTO>('POST', '/events', {
          ...details,
          start: from,
          end: to
        })
        ids.set(made.summary, made.id)
      }
      app = await launchApp({
        appDir: APP_DIR,
        configHome: join(work, 'config'),
        env: { VOICE_BACKEND_URL: backend.url, VOICE_BACKEND_DEV_EMAIL: email }
      })
      await app.waitFor(element('.command-input'), 'the app')
      await viewport(app, 1200, 900)
      await click(app, button(vi.header.signInDev), 'dev sign-in')
      await app.waitFor(hasText(vi.app.signedInLocal), 'signed in')
    })

    afterEach(async (context) => {
      const { passed } = context as unknown as { passed?: boolean }
      if (passed === false && failures++ < 3) {
        const file = join(work, `failure-${failures}.png`)
        await app?.screenshot(file).catch(() => undefined)
        console.error(`screenshot: ${file}\nrenderer logs:\n${app?.logs.slice(-20).join('\n')}`)
      }
    })

    after(async () => {
      await app?.close()
      await backend?.stop()
      if (failures === 0) rmSync(work, { recursive: true, force: true })
    })

    it('lists what comes next and what has just been, in the colours of the tags', async () => {
      await app.waitFor(row(MEETING), 'the calendar beside the chat')
      // The daily event has one row, however many of its days are ahead.
      assert.deepEqual(await titles('upcoming'), [MEETING, GYM, LUNCH, CALL, DEFENCE])
      assert.deepEqual(await titles('recent'), [STANDUP, DENTIST, REPORT])
      // Each in the group of its first day (this week, this month, later), the groups in that order; what has just
      // been comes last. Which group tomorrow is in depends on the day of the week.
      const groupOf = (title: string): string =>
        `${row(title)}?.closest('section[data-group]')?.dataset.group`
      const listed = await coming()
      const expected = new Map<string, string>([[MEETING, 'thisWeek']])
      for (const title of [GYM, LUNCH, CALL, DEFENCE]) {
        const event = listed.find((one) => one.summary === title)
        assert.ok(event, title)
        expected.set(title, agendaGroupOf(event, Date.now()))
      }
      for (const [title, group] of expected)
        assert.equal(await app.evaluate(groupOf(title)), group, title)
      const order = AGENDA_GROUPS.filter((id) => [...expected.values()].includes(id))
      assert.deepEqual(
        await app.evaluate(
          `[...document.querySelectorAll('.agenda-panel .agenda-heading')].map(x => x.innerText)`
        ),
        [...order.map((id) => vi.agenda.groups[id]), vi.agenda.recent]
      )
      assert.equal(await app.evaluate(colorOf(row(MEETING))), eventColorHex('blueberry'))
      assert.equal(await app.evaluate(colorOf(row(CALL))), '', 'no tag: the colour of the app')
      const now = `[...document.querySelectorAll('.agenda-now')].map(x => x.closest('.agenda-row').querySelector('.agenda-title').innerText)`
      assert.deepEqual(await app.evaluate(now), [MEETING])
    })

    it('shows the details on the cards of an answer', async () => {
      assert.equal((await ask('Ngày mai tôi có lịch gì?')).intent, 'LIST_EVENTS')
      const kind = `[...document.querySelectorAll('.chat-message.assistant')].at(-1).dataset.kind`
      assert.equal(await app.evaluate(kind), 'list')
      const lunch = await app.evaluate<string>(`${card(LUNCH)}.innerText`)
      for (const detail of ['12:00 – 13:00', 'Nhà hàng Ngon', vi.event.colors.tangerine])
        assert.ok(lunch.includes(detail), `${detail} in ${lunch}`)
      const gym = await app.evaluate<string>(`${card(GYM)}.innerText`)
      for (const detail of [vi.event.repeats.daily, vi.event.noReminder, vi.event.free])
        assert.ok(gym.includes(detail), `${detail} in ${gym}`)
      assert.equal(await app.evaluate(colorOf(card(LUNCH))), eventColorHex('tangerine'))
      await shoot('1-cards')
    })

    it('changes the details of an event and shows them in the chat and beside it', async () => {
      await click(app, row(MEETING), MEETING)
      await app.waitFor(form, 'the form')
      await shoot('2-editor')
      await pressKey(app, 'Escape')
      await app.waitFor(`!${form}`, 'Escape closes the form')

      await click(app, button(vi.event.editNamed(LUNCH)), 'edit button of the card')
      const place = field(vi.editor.place)
      await app.waitFor(`${place}?.value === 'Nhà hàng Ngon'`, 'the details it has')
      assert.equal(await app.evaluate(`${field(vi.event.colors.tangerine)}.checked`), true)
      await fill(app, place, 'Quán Bụi, Quận 1')
      await choose(app, field(vi.editor.reminders), 'custom')
      await choose(app, field(vi.editor.showAs), 'free')
      await click(app, field(vi.event.colors.grape), 'another tag')
      await fill(app, field(vi.editor.description), 'Mang theo hợp đồng')
      await save()

      const id = ids.get(LUNCH)
      const saved = await server<CalendarEventDTO>('GET', `/events/${id}`)
      assert.equal(saved.location, 'Quán Bụi, Quận 1')
      assert.deepEqual(saved.reminders, [30])
      assert.equal(saved.color, 'grape')
      assert.equal(saved.showAs, 'free')
      assert.equal(saved.description, 'Mang theo hợp đồng')
      assert.equal(saved.summary, LUNCH)
      assert.match(saved.start.dateTime, /T12:00/)

      const grape = JSON.stringify(eventColorHex('grape'))
      await app.waitFor(
        `${colorOf(card(LUNCH))} === ${grape} && ${colorOf(row(LUNCH))} === ${grape}`,
        'the new colour in both places'
      )
      const shown = await app.evaluate<string>(`${card(LUNCH)}.innerText`)
      for (const detail of ['Quán Bụi, Quận 1', vi.event.before(30, 'minutes'), vi.event.free])
        assert.ok(shown.includes(detail), `${detail} in ${shown}`)
      assert.ok(shown.includes('Mang theo hợp đồng'), shown)
    })

    it('moves an event, gives it a rule of its own, and changes this one and the later ones', async () => {
      const { editor: t } = vi
      const named = (name: string): string => element(`dialog [aria-label="${name}"]`)
      const day = on(4, '09:30').slice(0, 10)
      const until = on(4 + 40, '00:00').slice(0, 10)
      await click(app, row(DEFENCE), DEFENCE)
      await app.waitFor(form, 'the form')
      // The calendar of the app has no guests, video calls, e-mails or visibility.
      for (const label of [t.guests.label, t.visibility, t.answer])
        assert.equal(
          await app.evaluate(`!!${form}.innerText.includes(${JSON.stringify(label)})`),
          false,
          label
        )
      await setInput(app, named(t.times.startDate), day)
      await setInput(app, named(t.times.startTime), '09:30')
      assert.equal(
        await app.evaluate(`${named(t.times.endTime)}.value`),
        '12:30',
        'as long as before'
      )
      await choose(app, field(t.repeat), 'own')
      await fill(app, field(t.rule.every), '2')
      await choose(app, named(t.rule.unit), 'daily')
      await choose(app, field(t.rule.end), 'until')
      await setInput(app, named(t.rule.until), until)
      await save()
      const days = async (title: string): Promise<CalendarEventDTO[]> =>
        (await coming()).filter((event) => event.summary === title)
      const first = (await days(DEFENCE))[0]
      assert.deepEqual(first.repeatRule, { every: 'daily', interval: 2, until })
      assert.deepEqual(
        [first.start, first.end].map((edge) => Date.parse(edge.dateTime)),
        [on(4, '09:30'), on(4, '12:30')].map(Date.parse)
      )

      // From its first day on, under another name and an hour later; the next series ends after three times.
      await app.waitFor(
        `${row(DEFENCE)}?.innerText.includes('09:30')`,
        'the new time beside the chat'
      )
      await click(app, row(DEFENCE), DEFENCE)
      await app.waitFor(`${field(t.scopes.following)} && ${form}`, 'the form of a series')
      await fill(app, field(t.name), DEFENCE_LATER)
      await setInput(app, named(t.times.startTime), '10:30')
      await click(app, `${form}.querySelector('.editor-rule > summary')`, 'its rule')
      await choose(app, field(t.rule.end), 'count')
      await fill(app, named(t.rule.count), '3')
      await click(app, field(t.scopes.following), 'this one and the later ones')
      await save()
      const later = await days(DEFENCE_LATER)
      assert.deepEqual(
        later.map((event) => Date.parse(event.start.dateTime)),
        [on(4, '10:30'), on(6, '10:30'), on(8, '10:30')].map(Date.parse)
      )
      assert.deepEqual(await days(DEFENCE), [])
      await app.waitFor(
        `${row(DEFENCE_LATER)}?.innerText.includes('10:30')`,
        'the later ones beside the chat'
      )
      await server('DELETE', `/events/${later[0].seriesId}`)
      await server('POST', '/events', {
        summary: DEFENCE,
        start: on(3, '13:00'),
        end: on(3, '16:00')
      })
    })

    it('changes one day of a repeating event alone', async () => {
      await click(app, row(GYM), GYM)
      await app.waitFor(`${field(vi.editor.scopes.occurrence)}?.checked`, 'only this day is meant')
      await fill(app, field(vi.editor.name), GYM_ALONE)
      await save()
      await app.waitFor(`${card(GYM_ALONE)} && !${card(GYM)}`, 'the new name on its card')
      // The next of the other days follows in the list.
      assert.deepEqual(await titles('upcoming'), [MEETING, GYM_ALONE, LUNCH, CALL, GYM, DEFENCE])

      const events = await coming()
      const times = (title: string): number[] =>
        events.filter((e) => e.summary === title).map((e) => Date.parse(e.start.dateTime))
      const changed = events.find((event) => event.summary === GYM_ALONE)
      assert.deepEqual(times(GYM_ALONE), [Date.parse(on(1, '06:00'))])
      assert.deepEqual([changed?.repeat, changed?.seriesId], [undefined, undefined])
      assert.deepEqual(times(GYM).slice(0, 2), [on(2, '06:00'), on(3, '06:00')].map(Date.parse))

      // It is an event of its own now: no choice any more.
      await click(app, row(GYM_ALONE), GYM_ALONE)
      await app.waitFor(`${field(vi.editor.name)}?.value === ${JSON.stringify(GYM_ALONE)}`, 'form')
      assert.equal(await app.evaluate(hasText(vi.editor.scopes.label)), false)
      await pressKey(app, 'Escape')
      await app.waitFor(`!${form}`, 'the form closed')
    })

    it('changes every day of a repeating event, and how it repeats', async () => {
      const { occurrence, series, fixed } = vi.editor.scopes
      const upcoming = [MEETING, GYM_ALONE, LUNCH, CALL, GYM_RENAMED, DEFENCE]
      assert.equal((await ask('Ngày kia tôi có lịch gì?')).intent, 'LIST_EVENTS')
      await click(app, row(GYM), GYM)
      await click(app, field(series), 'every day is meant')
      await fill(app, field(vi.editor.name), GYM_RENAMED)
      await save()
      await app.waitFor(`${card(GYM_RENAMED)} && !${card(GYM)}`, 'the new name on its card')
      assert.deepEqual(await titles('upcoming'), upcoming)
      const all = (await coming()).filter((event) => event.seriesId === ids.get(GYM))
      assert.ok(all.length > 2, `${all.length} days`)
      assert.deepEqual([...new Set(all.map((event) => event.summary))], [GYM_RENAMED])

      await click(app, row(GYM_RENAMED), GYM_RENAMED)
      await choose(app, field(vi.editor.repeat), 'weekly')
      await app.waitFor(
        `${field(series)}.checked && ${field(occurrence)}.disabled && ${hasText(fixed)}`,
        'a new repetition is for all'
      )
      await save()
      await app.waitFor(
        `${card(GYM_RENAMED)}?.innerText.includes(${JSON.stringify(vi.event.repeats.weekly)})`,
        'the new repetition on the card'
      )
      assert.deepEqual(await titles('upcoming'), upcoming)
      // Counted from the day that was open; the one changed alone stays as it was.
      const weeks = (await coming()).filter((event) => event.summary === GYM_RENAMED).slice(0, 2)
      assert.deepEqual(
        weeks.map((event) => [event.repeat, Date.parse(event.start.dateTime)]),
        [on(2, '06:00'), on(9, '06:00')].map((start) => ['weekly', Date.parse(start)])
      )
      assert.equal((await coming()).filter((event) => event.summary === GYM_ALONE).length, 1)
    })

    it('asks into what an event is to change, and takes a click or words', async () => {
      const last = `[...document.querySelectorAll('.chat-message.assistant')].at(-1)`
      assert.equal((await ask('Đổi màu lịch gọi điện cho Alice')).intent, 'UPDATE_EVENT')
      const offered = `[...${last}.querySelectorAll('.choice-value')].map(b => b.innerText.trim())`
      assert.equal(
        (await app.evaluate<string[]>(offered)).length,
        11,
        'the colours of Google Calendar'
      )
      assert.equal(await app.evaluate(`!!${last}.querySelector('.choice-time-input')`), false)
      await shoot('4-colours')
      const answers = `document.querySelectorAll('.chat-message.assistant .intent-tag').length`
      const before = await app.evaluate<number>(answers)
      const basil = `[...${last}.querySelectorAll('.choice-value')].find(b => b.style.getPropertyValue('--event') === ${JSON.stringify(eventColorHex('basil'))})`
      await click(app, basil, 'a colour')
      await app.waitFor(`${answers} > ${before}`, 'the answer to the click')
      await app.waitFor(
        `${colorOf(row(CALL))} === ${JSON.stringify(eventColorHex('basil'))}`,
        'the new colour beside the chat'
      )

      const asked = await ask('đổi địa điểm gọi điện cho Alice')
      assert.ok(asked.text.includes(CALL), asked.text)
      assert.equal(
        await app.evaluate(`!!${last}.querySelector('.choice-list')`),
        false,
        'words only'
      )
      await ask('Zalo')
      await ask('có')
      const saved = await server<CalendarEventDTO>('GET', `/events/${ids.get(CALL)}`)
      assert.deepEqual([saved.color, saved.location], ['basil', 'Zalo'])
    })

    it('keeps what was typed when it cannot be saved, and says why', async () => {
      await click(app, row(CALL), CALL)
      await server('DELETE', `/events/${ids.get(CALL)}`)
      await fill(app, field(vi.editor.place), 'Quán cà phê')
      await click(app, button(vi.editor.save, 'dialog'), 'save')
      await app.waitFor(hasText(vi.editor.failed(vi.errors.NOT_FOUND)), 'the reason')
      assert.equal(await app.evaluate(`${field(vi.editor.place)}.value`), 'Quán cà phê')
      await click(app, button(vi.editor.cancel, 'dialog'), 'cancel')
      await app.waitFor(`!${form}`, 'cancelled')
    })

    it('turns the microphone off while the form is open', async () => {
      await click(app, element('.mic-btn-start:enabled'), 'start listening')
      await app.waitFor(element('.mic-btn-stop'), 'listening')
      await click(app, row(LUNCH), LUNCH)
      await app.waitFor(`${form} && ${element('.mic-btn-start')}`, 'the microphone is off')
      await pressKey(app, 'Escape')
      await app.waitFor(`!${form}`, 'the form closed')
    })

    it('offers no change of an event that waits for a decision', async () => {
      const last = `[...document.querySelectorAll('.chat-message.assistant')].at(-1)`
      assert.equal((await ask('Xóa lịch ăn trưa ngày mai')).intent, 'DELETE_EVENT')
      assert.equal(await app.evaluate(`${last}.dataset.kind`), 'question')
      assert.ok(await app.evaluate(hasText(vi.chat.needsConfirm)))
      assert.equal(await app.evaluate(`!!${last}.querySelector('.event-card')`), true)
      assert.equal(await app.evaluate(`!!${last}.querySelector('.event-card-edit')`), false)
      await shoot('3-question')
      await app.clickButton(vi.chat.cancel)
      await app.waitFor(`${last}.dataset.kind === 'cancelled'`, 'cancelled')
      assert.equal(await app.evaluate(`!!${element('[data-kind=question]')}`), false)
    })

    it('fits every width; a narrow window opens the calendar on demand', async () => {
      for (const [width, height] of [
        [1200, 900],
        [860, 700],
        [859, 900],
        [640, 820],
        [360, 640]
      ]) {
        await viewport(app, width, height)
        await app.waitFor(`!!${row(MEETING)} === ${width >= 860}`, `the calendar at ${width} px`)
        const fits = await app.evaluate(`({
        sideways: document.documentElement.scrollWidth > innerWidth,
        input: document.querySelector('.input-footer').getBoundingClientRect().bottom <= innerHeight + 1
      })`)
        assert.deepEqual(fits, { sideways: false, input: true }, `${width} px`)
      }
      await click(app, element('.agenda-panel summary'), 'the calendar in a narrow window')
      await app.waitFor(row(MEETING), 'its events')
      const chat = await app.evaluate<number>(`${element('.chat-feed')}.clientHeight`)
      assert.ok(chat > 120, `the chat keeps ${chat} px`)
      assert.deepEqual(
        app.logs.filter((line) => line.startsWith('[exception]')),
        []
      )
    })
  }
)
