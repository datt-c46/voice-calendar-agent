/** The form of a repeating event in the built app: one occurrence or all of them. Run by workspace-smoke.ts. */
import assert from 'node:assert/strict'
import type { CalendarEventDTO } from '../../src/shared/backend'
import { vi } from '../../src/shared/i18n/vi'
import type { ElectronApp } from './electronApp'
import { button, choose, click, element, field, fill, hasText, pressKey } from './page'
import type { Stub } from './stubBackend'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const GYM = 'Tập gym mỗi tối'
const ALONE = 'Tập gym với Bình'

/** An evening of the series `gym`, as the app's own calendar numbers them; 0 is tomorrow. */
function evening(index: number, days = index): CalendarEventDTO {
  const date = new Date(Date.now() + 7 * HOUR + (days + 1) * DAY).toISOString().slice(0, 10)
  const at = (hour: number): CalendarEventDTO['start'] => ({
    dateTime: `${date}T${hour}:00:00+07:00`,
    timeZone: 'Asia/Bangkok'
  })
  return {
    id: `gym_${index}`,
    seriesId: 'gym',
    summary: GYM,
    start: at(18),
    end: at(19),
    allDay: false,
    status: 'confirmed',
    provider: 'local',
    repeat: 'daily'
  }
}

interface AxNode {
  ignored: boolean
  role?: { value: string }
  name?: { value: string }
  description?: { value: string }
  properties?: { name: string; value: { value: unknown } }[]
}

export async function smokeEditor(
  app: ElectronApp,
  stub: Stub,
  shot: (name: string) => Promise<void>
): Promise<void> {
  const t = vi.editor
  const form = element('dialog[open] .event-editor')
  const [one, later, all] = [
    field(t.scopes.occurrence),
    field(t.scopes.following),
    field(t.scopes.series)
  ]
  const shown = await app.evaluate<number>(`document.querySelectorAll('.event-card').length`)
  /** The cards below: the event itself, as it was just made, then three evenings of it. */
  const card = (n: number): string => `document.querySelectorAll('.event-card')[${shown + n}]`
  const pencil = (n: number): string => `${card(n)}.querySelector('.event-card-edit')`
  const cardText = (n: number): Promise<string> => app.evaluate(`${card(n)}.innerText`)
  const row = (title: string): string =>
    `[...document.querySelectorAll('.agenda-row')].find(r =>
      r.querySelector('.agenda-title').innerText === ${JSON.stringify(title)})`
  const rows = `[...document.querySelectorAll('.agenda-title')].map(x => x.innerText).join(' | ')`
  const save = async (): Promise<void> => {
    await click(app, button(t.save, 'dialog'), 'save')
    await app.waitFor(`!${form}`, 'the form closes')
  }
  const sent = (id: string): unknown[] =>
    stub.requests(`PATCH /calendar/events/${id}`).map((call) => call.body)

  const made = { ...evening(0), id: 'gym', seriesId: undefined }
  const [make, list] = ['Đặt lịch tập gym mỗi tối', 'Xem các buổi tập gym']
  stub.events = [evening(0), evening(1), evening(2)]
  stub.answers[make] = { message: 'Đã đặt lịch.', intent: 'CREATE_EVENT', events: [made] }
  stub.answers[list] = { message: 'Có 3 buổi.', intent: 'LIST_EVENTS', events: stub.events }
  await app.typeCommand(make)
  await app.waitFor(`${card(0)} && ${row(GYM)}`, 'the new event in the chat and beside it')
  await app.typeCommand(list)
  await app.waitFor(card(3), 'its evenings')

  // The event itself: everything that changes, changes for all.
  await click(app, pencil(0), 'the event itself')
  await app.waitFor(hasText(t.scopes.whole), 'what a change applies to')
  assert.equal(await app.evaluate(`!!${one}`), false, 'nothing to choose')
  await pressKey(app, 'Escape')
  await app.waitFor(`!${form}`, 'the form closed')

  // Only this one is chosen first; the keyboard reaches the choice and changes it.
  await click(app, row(GYM), GYM)
  await app.waitFor(`${one}?.checked`, 'only this one')
  await shot('08-editor-occurrence')
  await app.evaluate(`${field(t.repeat)}.focus()`)
  await pressKey(app, 'Tab')
  assert.equal(await app.evaluate(`document.activeElement === ${one}`), true)
  for (const next of [later, all]) {
    await pressKey(app, 'ArrowDown')
    assert.equal(await app.evaluate(`document.activeElement === ${next} && ${next}.checked`), true)
  }
  await save()
  assert.deepEqual(sent('gym_0'), [], 'another choice alone changes nothing')

  // Another repetition takes the choice away, and says why; the old one gives it back.
  await click(app, row(GYM), GYM)
  await app.waitFor(`${one}?.checked`, 'only this one again')
  await choose(app, field(t.repeat), 'weekly')
  await app.waitFor(`${all}.checked && ${one}.disabled && ${hasText(t.scopes.fixed)}`, 'for all')
  const { nodes } = await app.cdp<{ nodes: AxNode[] }>('Accessibility.getFullAXTree')
  const spoken = (role: string, name: string): string[] =>
    nodes
      .filter((node) => !node.ignored && node.role?.value === role && node.name?.value === name)
      .map((node) => {
        const states = node.properties?.filter(({ value }) => value.value === true) ?? []
        return [node.description?.value, ...states.map((state) => state.name)]
          .filter((part) => part && part !== 'focusable')
          .join(', ')
      })
  assert.deepEqual(spoken('group', t.scopes.label), [t.scopes.fixed])
  assert.deepEqual(spoken('radio', t.scopes.occurrence), ['disabled'])
  await shot('08-editor-fixed')
  await choose(app, field(t.repeat), 'daily')
  await app.waitFor(`${one}.checked && !${one}.disabled`, 'the own choice is back')
  assert.equal(await app.evaluate(hasText(t.scopes.fixed)), false)
  await pressKey(app, 'Escape')
  await app.waitFor(`!${form}`, 'the form closed')

  // One evening alone leaves the series; the focus stays on its card.
  stub.patchEvent = (_id, { summary = '' }) => {
    const alone = { ...evening(0), id: 'alone', seriesId: undefined, repeat: undefined, summary }
    stub.events = [alone, evening(1), evening(2)]
    return alone
  }
  await click(app, pencil(1), 'the first evening')
  await fill(app, field(t.name), ALONE)
  await save()
  assert.deepEqual(sent('gym_0'), [{ summary: ALONE }])
  await app.waitFor(`${rows} === ${JSON.stringify(`${ALONE} | ${GYM}`)}`, 'both beside the chat')
  assert.equal(await app.evaluate(`document.activeElement === ${pencil(1)}`), true)
  const alone = await cardText(1)
  assert.ok(alone.includes(ALONE) && !alone.includes(vi.event.repeats.daily), alone)
  await app.waitFor(`${card(0)}.innerText === ${card(2)}.innerText`, 'the next one stands for all')
  assert.ok((await cardText(0)).includes(GYM))

  // All of them: every card but the one that left.
  stub.patchEvent = (id, { color }) => {
    const tag = color ? { color } : {}
    stub.events = [stub.events[0], { ...evening(1), ...tag }, { ...evening(2), ...tag }]
    return stub.events.find((event) => event.id === id)
  }
  await click(app, row(GYM), GYM)
  await click(app, all, 'all of them')
  await click(app, field(vi.event.colors.grape), 'another tag')
  await save()
  assert.deepEqual(sent('gym_1'), [{ color: 'grape', scope: 'series' }])
  const colors = `[0, 1, 2, 3].map(n => document.querySelectorAll('.event-card')[${shown} + n].dataset.color ?? '-').join()`
  await app.waitFor(`${colors} === 'grape,-,grape,grape'`, 'the tag on all of them')

  // Every week from the second evening on: it is the first one now, and the third evening is gone.
  stub.patchEvent = () => {
    const weekly = [evening(0, 1), evening(1, 8)]
    const changed = { repeat: 'weekly', color: 'grape' } as const
    const week = weekly.map((event) => ({ ...event, ...changed }))
    stub.events = [stub.events[0], ...week]
    return week[0]
  }
  let release = (): void => undefined
  stub.hold = new Promise((done) => (release = done))
  await click(app, row(GYM), GYM)
  await choose(app, field(t.repeat), 'weekly')
  await save()
  assert.deepEqual(sent('gym_1').at(-1), { repeat: 'weekly', scope: 'series' })
  assert.equal(await app.evaluate(rows), `${ALONE} | ${GYM}`, 'before the calendar is read again')
  const reads = stub.requests('GET /calendar/events').length
  // Another answer reads the calendar too; the form waits for that newer one.
  await app.typeCommand(make)
  await app.waitFor(card(4), 'another answer')
  assert.ok(stub.requests('GET /calendar/events').length > reads)
  assert.equal(await app.evaluate(`!!${pencil(3)}`), true)
  release()
  stub.hold = undefined
  await app.waitFor(`!${pencil(3)}`, 'an evening that is gone cannot be changed')
  for (const n of [0, 2]) assert.ok((await cardText(n)).includes(vi.event.repeats.weekly))
  assert.ok((await cardText(3)).includes(vi.event.repeats.daily), 'it stays as it was shown')
  assert.equal(await app.evaluate(rows), `${ALONE} | ${GYM}`)
  await shot('08-chat-series')
  stub.events = []
}
