import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { describeError, parseIpcError } from '../src/shared/errors'
import { DEFAULT_BACKEND_URL, resolveBackendConfig } from '../src/main/backend/config'
import { loadEnvConfig, parseEnvFile } from '../src/main/envConfig'
import { chunkTextForTts } from '../src/renderer/src/services/tts/piperProvider'
import { spokenReply } from '../src/renderer/src/services/tts/responseFormatter'
import {
  formatEventDate,
  formatEventEnd,
  formatEventTime,
  lastAllDayDate
} from '../src/renderer/src/utils/eventFormat'
import { intentLabel } from '../src/renderer/src/utils/intentLabel'
import {
  asksTime,
  asksValue,
  choiceIdsOf,
  choiceText,
  pickedTimeText,
  pickerMin,
  questionText
} from '../src/renderer/src/utils/choices'
import { timeZoneGroups } from '../src/renderer/src/utils/timeZones'
import { vadAssetBaseUrl } from '../src/renderer/src/utils/vadAssets'
import type { AgentChoiceDTO } from '../src/shared/backend'
import type { Messages } from '../src/shared/i18n'
import { en } from '../src/shared/i18n/en'
import { vi } from '../src/shared/i18n/vi'
import { zh } from '../src/shared/i18n/zh'

describe('resolveBackendConfig', () => {
  it('defaults to localhost:4001, the port of the server in Docker', () => {
    assert.equal(DEFAULT_BACKEND_URL, 'http://localhost:4001')
    const c = resolveBackendConfig({})
    assert.equal(c.baseUrl, DEFAULT_BACKEND_URL)
    assert.equal(c.apiUrl, `${DEFAULT_BACKEND_URL}/api/v1`)
    assert.equal(c.devLoginEmail, null)
    assert.equal(c.warning, null)
  })

  it('accepts http(s) URLs with a path prefix and strips trailing slashes', () => {
    const c = resolveBackendConfig({ VOICE_BACKEND_URL: ' https://api.example.com/voice/ ' })
    assert.equal(c.apiUrl, 'https://api.example.com/voice/api/v1')
  })

  it('rejects other schemes, credentials and query strings', () => {
    for (const bad of [
      'file:///tmp',
      'javascript:alert(1)',
      'http://u:p@host',
      'http://host/?x=1',
      'not a url'
    ]) {
      const c = resolveBackendConfig({ VOICE_BACKEND_URL: bad })
      assert.equal(c.baseUrl, DEFAULT_BACKEND_URL, bad)
      assert.ok(c.warning, bad)
    }
  })

  it('only offers dev login for a plausible email', () => {
    assert.equal(
      resolveBackendConfig({ VOICE_BACKEND_DEV_EMAIL: 'dev@example.com' }).devLoginEmail,
      'dev@example.com'
    )
    assert.equal(resolveBackendConfig({ VOICE_BACKEND_DEV_EMAIL: 'nope' }).devLoginEmail, null)
  })
})

describe('parseEnvFile', () => {
  it('keeps only VOICE_BACKEND_* keys (old secrets in .env are ignored)', () => {
    const parsed = parseEnvFile(
      [
        '# comment',
        'GOOGLE_CLIENT_SECRET=should-not-load',
        'GEMINI_API_KEY="nope"',
        'VOICE_BACKEND_URL="http://localhost:4000"',
        "VOICE_BACKEND_DEV_EMAIL='dev@example.com'",
        'VOICE_BACKEND_EMPTY=',
        'garbage line'
      ].join('\r\n')
    )
    assert.deepEqual(parsed, {
      VOICE_BACKEND_URL: 'http://localhost:4000',
      VOICE_BACKEND_DEV_EMAIL: 'dev@example.com'
    })
  })
})

describe('loadEnvConfig', () => {
  it('takes a key from the environment, then from the first file that has it', (t) => {
    const folder = mkdtempSync(join(tmpdir(), 'vca-env-'))
    t.after(() => rmSync(folder, { recursive: true, force: true }))
    const file = (name: string, content: string): string => {
      writeFileSync(join(folder, name), content)
      return join(folder, name)
    }
    const files = [
      join(folder, 'missing.env'),
      file('project.env', 'VOICE_BACKEND_URL=http://project:4000'),
      file(
        'user.env',
        'VOICE_BACKEND_URL=http://user:4000\nVOICE_BACKEND_DEV_EMAIL=dev@example.com'
      )
    ]
    const load = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => {
      loadEnvConfig(files, env)
      return env
    }
    assert.deepEqual(load({}), {
      VOICE_BACKEND_URL: 'http://project:4000',
      VOICE_BACKEND_DEV_EMAIL: 'dev@example.com'
    })
    assert.equal(load({ VOICE_BACKEND_URL: 'http://env:1' })['VOICE_BACKEND_URL'], 'http://env:1')
  })
})

describe('error codes', () => {
  it('describes known codes and falls back to the server message', () => {
    assert.match(describeError('RATE_LIMITED'), /quá nhanh/)
    assert.equal(describeError('SOMETHING_NEW', 'server text'), 'server text')
    assert.equal(describeError('constructor', 'fallback'), 'fallback') // no prototype lookups
  })

  it('parses codes out of Electron IPC errors', () => {
    const e = new Error(
      "Error invoking remote method 'stt:transcribe': Error: STT_UNAVAILABLE: Speech-to-text is disabled"
    )
    assert.deepEqual(parseIpcError(e), {
      code: 'STT_UNAVAILABLE',
      message: 'Máy chủ chưa bật nhận dạng giọng nói.'
    })
    const unknown = parseIpcError(new Error("Error invoking remote method 'x': Error: boom"))
    assert.deepEqual(unknown, { code: undefined, message: 'boom' })
    assert.equal(parseIpcError(new Error('NEW_CODE: details')).message, 'details')
  })
})

describe('chunkTextForTts', () => {
  it('keeps short text whole', () => {
    assert.deepEqual(chunkTextForTts('  Xin chào.  '), ['Xin chào.'])
    assert.deepEqual(chunkTextForTts('   '), [])
  })

  it('splits long text at sentence, then word boundaries, within the limit', () => {
    const sentence = 'Bạn có cuộc họp nhóm lúc 9 giờ sáng mai tại phòng họp lớn. '
    const text = sentence.repeat(40)
    const chunks = chunkTextForTts(text, 200)
    assert.ok(chunks.length > 1)
    for (const c of chunks) {
      assert.ok(c.length <= 200, `${c.length}`)
      assert.ok(c.endsWith('.'), c)
    }
    assert.equal(chunks.join(' '), text.trim())

    const words = chunkTextForTts('từ '.repeat(500), 100)
    assert.ok(words.every((c) => c.length <= 100 && !c.startsWith(' ')))
    const blob = chunkTextForTts('x'.repeat(250), 100)
    assert.deepEqual(
      blob.map((c) => c.length),
      [100, 100, 50]
    )
  })
})

describe('event formatting', () => {
  it('formats in the event time zone', () => {
    assert.equal(formatEventTime('2026-11-06T15:00:00+07:00', 'Asia/Bangkok'), '15:00 • 06/11/2026')
    assert.equal(
      formatEventTime('2026-11-06T15:00:00+07:00', 'America/New_York'),
      '03:00 • 06/11/2026'
    )
    assert.equal(formatEventTime('garbage'), 'garbage')
  })

  it('ignores an invalid time zone instead of throwing', () => {
    assert.match(
      formatEventTime('2026-11-06T15:00:00+07:00', 'Mars/Base'),
      /^\d{2}:\d{2} • \d{2}\/\d{2}\/2026$/
    )
  })

  it('handles all-day dates with an exclusive end', () => {
    assert.equal(formatEventDate('2026-11-06'), '06/11/2026')
    assert.equal(lastAllDayDate('2026-11-06', '2026-11-07'), null) // single day
    assert.equal(lastAllDayDate('2026-11-06', '2026-11-09'), '2026-11-08')
    assert.equal(lastAllDayDate('2026-12-31', '2027-01-02'), '2027-01-01')
  })

  it('shows only the end time when the event ends on the day it starts', () => {
    const tz = 'Asia/Bangkok'
    assert.equal(
      formatEventEnd('2026-11-06T10:00:00+07:00', tz, '2026-11-06T09:00:00+07:00', tz),
      '10:00'
    )
    // Ends the next day (in the shown zone): keep the date.
    assert.equal(
      formatEventEnd('2026-11-07T01:00:00+07:00', tz, '2026-11-06T23:00:00+07:00', tz),
      '01:00 • 07/11/2026'
    )
    // Same instant pair, but the shown zone puts the start on the previous day.
    assert.equal(
      formatEventEnd(
        '2026-11-06T10:00:00+07:00',
        tz,
        '2026-11-06T09:00:00+07:00',
        'America/New_York'
      ),
      '10:00 • 06/11/2026'
    )
    assert.equal(formatEventEnd('2026-11-06T10:00:00+07:00', tz), '10:00 • 06/11/2026') // no start
    assert.equal(formatEventEnd('garbage', tz, '2026-11-06T09:00:00+07:00', tz), 'garbage')
    assert.equal(formatEventEnd(undefined, tz, '2026-11-06T09:00:00+07:00', tz), '')
  })
})

describe('intentLabel', () => {
  it('names the known agent intents in Vietnamese', () => {
    assert.equal(intentLabel('CREATE_EVENT'), 'Tạo lịch')
    assert.equal(intentLabel('LIST_EVENTS'), 'Xem lịch')
    assert.equal(intentLabel('DELETE_EVENT'), 'Xóa lịch')
    assert.equal(intentLabel('CONFIRM_ACTION'), 'Đã xác nhận')
    assert.equal(intentLabel('ERROR'), 'Lỗi')
  })

  it('turns an unknown intent into readable words without prototype lookups', () => {
    assert.equal(intentLabel('SMALL_TALK'), 'Small talk')
    assert.equal(intentLabel('constructor'), 'Constructor')
    assert.equal(intentLabel(''), '')
  })
})

describe('vadAssetBaseUrl', () => {
  it('points next to index.html in dev (http) and in the packaged app (file://)', () => {
    assert.equal(vadAssetBaseUrl('http://localhost:5173/'), 'http://localhost:5173/vad/')
    assert.equal(
      vadAssetBaseUrl('file:///opt/app/resources/app.asar/out/renderer/index.html'),
      'file:///opt/app/resources/app.asar/out/renderer/vad/'
    )
  })
})

describe('spokenReply', () => {
  it("reads the backend's short spoken reply, not the full written message", () => {
    const reply = {
      message: 'Đã tạo lịch "Họp với A" (15:00 - 16:00, Thứ Năm 05/11/2026).',
      speech: 'Đã tạo lịch Họp với A lúc 3 giờ chiều mai.'
    }
    assert.equal(spokenReply(reply), 'Đã tạo lịch Họp với A lúc 3 giờ chiều mai.')
  })

  it('falls back to the written message adapted for speech when there is no spoken reply', () => {
    // Answers main synthesizes itself (offline, signed out…) carry no `speech`.
    assert.equal(spokenReply({ message: 'Đã xóa lịch "Gym"' }), 'Đã xóa lịch Gym.')
    assert.equal(
      spokenReply({ message: 'Mất kết nối máy chủ.', speech: '   ' }),
      'Mất kết nối máy chủ.'
    )
  })

  it('returns nothing to read for an empty answer', () => {
    assert.equal(spokenReply({ message: '' }), '')
    assert.equal(spokenReply({ message: '  ', speech: '' }), '')
    assert.equal(spokenReply({}), '')
  })
})

describe('question answer buttons', () => {
  const choices = [
    {
      id: '0123456789ab-1',
      kind: 'event' as const,
      label: 'Họp với Lan (15:00 - 16:00, Thứ Năm 05/11/2026)',
      eventId: 'a'
    },
    {
      id: '0123456789ab-2',
      kind: 'event' as const,
      label: 'Họp với Lan (15:00 - 16:00, Thứ Sáu 06/11/2026)',
      eventId: 'b'
    },
    { id: '0123456789ab-cancel', kind: 'cancel' as const, label: 'Hủy' }
  ]

  it('shows the question and the hint, not the numbered list the buttons repeat', () => {
    const message =
      'Có 2 lịch có thể phù hợp, bạn muốn xóa lịch nào?\n' +
      '1. Họp với Lan (15:00 - 16:00, Thứ Năm 05/11/2026)\n' +
      '2. Họp với Lan (15:00 - 16:00, Thứ Sáu 06/11/2026)\n' +
      'Bạn bấm chọn hoặc nói "số 1", "số 2"… nhé.'
    assert.deepEqual(questionText(message), {
      question: 'Có 2 lịch có thể phù hợp, bạn muốn xóa lịch nào?',
      hint: 'Bạn bấm chọn hoặc nói "số 1", "số 2"… nhé.'
    })
    assert.deepEqual(questionText('Chỉ có 2 lựa chọn. Bạn chọn số 1 đến 2 nhé:\n1. A\n2. B'), {
      question: 'Chỉ có 2 lựa chọn. Bạn chọn số 1 đến 2 nhé:'
    })
    assert.deepEqual(questionText('Không có danh sách'), { question: 'Không có danh sách' })
  })

  it('sends "Số n: label" for one event, "Số 1, 3" for several, the label for cancel', () => {
    const [one, two, cancel] = choices
    assert.equal(
      choiceText(choices, [two!]),
      'Số 2: Họp với Lan (15:00 - 16:00, Thứ Sáu 06/11/2026)'
    )
    assert.equal(choiceText(choices, [two!, one!]), 'Số 1, 2')
    assert.equal(choiceText(choices, [one!, cancel!]), 'Hủy')
    assert.equal(choiceIdsOf([two!]), '0123456789ab-2')
    assert.deepEqual(choiceIdsOf([one!, two!]), ['0123456789ab-1', '0123456789ab-2'])
    assert.equal(choiceIdsOf([one!, cancel!]), '0123456789ab-cancel')
  })

  it('knows a "when?" question by its buttons, and sends the label of the start picked', () => {
    const when: AgentChoiceDTO[] = [
      {
        id: 'abcdef012345-1',
        kind: 'time',
        label: 'Hôm nay 16:00',
        start: '2026-12-16T16:00:00+07:00'
      },
      {
        id: 'abcdef012345-2',
        kind: 'time',
        label: 'Ngày mai 09:00',
        start: '2026-12-17T09:00:00+07:00'
      },
      { id: 'abcdef012345-cancel', kind: 'cancel', label: 'Hủy' }
    ]
    assert.equal(asksTime(when), true)
    // Late in the day nothing is left to offer: the picker is still shown.
    assert.equal(asksTime(when.slice(2)), true)
    assert.equal(asksTime(choices), false)
    assert.equal(choiceText(when, [when[1]!]), 'Ngày mai 09:00')
    assert.equal(choiceIdsOf([when[1]!]), 'abcdef012345-2')
    assert.equal(choiceText(when, [when[2]!]), 'Hủy')
    const message =
      'Bạn muốn đặt lịch "Gọi Alice" vào lúc nào?\n1. Hôm nay 16:00\n2. Ngày mai 09:00\n' +
      'Bạn bấm chọn, hoặc nói giờ khác, ví dụ "3 giờ chiều mai".'
    assert.deepEqual(questionText(message), {
      question: 'Bạn muốn đặt lịch "Gọi Alice" vào lúc nào?',
      hint: 'Bạn bấm chọn, hoặc nói giờ khác, ví dụ "3 giờ chiều mai".'
    })
  })

  it('knows an "into what?" question by its values, and sends the label of the one picked', () => {
    const color: AgentChoiceDTO[] = [
      { id: 'abcdef012345-1', kind: 'value', label: 'Đỏ', color: 'tomato' },
      { id: 'abcdef012345-2', kind: 'value', label: 'Tím', color: 'grape' },
      { id: 'abcdef012345-cancel', kind: 'cancel', label: 'Hủy' }
    ]
    assert.equal(asksValue(color), true)
    // A colour or a notification is no time: no date picker.
    assert.equal(asksTime(color), false)
    assert.equal(asksValue(choices), false)
    assert.equal(asksValue([{ id: 'abcdef012345-cancel', kind: 'cancel', label: 'Hủy' }]), false)
    assert.equal(choiceText(color, [color[1]!]), 'Tím')
    assert.equal(choiceIdsOf([color[1]!]), 'abcdef012345-2')
    assert.equal(choiceText(color, [color[2]!]), 'Hủy')
  })

  it('sends a picked date and time in the form the server reads in every language', () => {
    assert.equal(pickedTimeText('2026-12-17T15:30'), '17/12/2026 15:30')
    assert.equal(pickedTimeText('2026-12-17T09:05:00'), '17/12/2026 09:05')
    assert.equal(pickedTimeText(''), null)
    assert.equal(pickedTimeText('2026-12-17'), null)
    assert.equal(pickerMin(new Date(2026, 0, 5, 7, 3)), '2026-01-05T07:03')
  })
})

describe('timeZoneGroups', () => {
  const at = new Date('2026-12-15T00:00:00Z')
  const options = (saved: string): { group: string; value: string; label: string }[] =>
    timeZoneGroups(saved, vi.settings.calendar.timeZoneRegions, at).flatMap((group) =>
      group.options.map((option) => ({ group: group.label, ...option }))
    )

  it('lists every zone of the runtime plus UTC, Asia first, without duplicates', () => {
    const all = options('Asia/Bangkok')
    const values = all.map((option) => option.value)
    assert.equal(all[0].group, 'Châu Á')
    assert.equal(new Set(values).size, values.length)
    for (const name of [...Intl.supportedValuesOf('timeZone'), 'UTC']) {
      assert.ok(values.includes(name), name)
    }
    assert.deepEqual(
      all.find((option) => option.value === 'Asia/Bangkok'),
      { group: 'Châu Á', value: 'Asia/Bangkok', label: 'Bangkok (GMT+07:00)' }
    )
    assert.equal(
      all.find((option) => option.value === 'America/New_York')?.label,
      'New York (GMT-05:00)'
    )
  })

  it('shows Ho Chi Minh once, under whichever name the server saved', () => {
    // The server stores the name its runtime resolves to, so Asia/Ho_Chi_Minh comes back as Asia/Saigon.
    for (const saved of ['Asia/Ho_Chi_Minh', 'Asia/Saigon']) {
      const matches = options(saved).filter((option) => option.label.startsWith('Ho Chi Minh'))
      assert.deepEqual(matches, [
        { group: 'Châu Á', value: saved, label: 'Ho Chi Minh (GMT+07:00)' }
      ])
    }
    assert.ok(options('Asia/Bangkok').some((option) => option.label.startsWith('Ho Chi Minh')))
  })

  it('always keeps the saved value selectable', () => {
    for (const saved of ['UTC', 'Etc/UTC', 'Etc/GMT-7', 'Mars/Olympus']) {
      const matches = options(saved).filter((option) => option.value === saved)
      assert.equal(matches.length, 1, saved)
      assert.equal(matches[0].group, 'Khác', saved)
    }
  })

  it('names the regions in the chosen language', () => {
    const labels = (messages: Messages): string[] =>
      timeZoneGroups('Asia/Bangkok', messages.settings.calendar.timeZoneRegions, at).map(
        (group) => group.label
      )
    assert.deepEqual(labels(en).slice(0, 3), ['Asia', 'Europe', 'Americas'])
    assert.deepEqual(labels(zh).slice(0, 3), ['亚洲', '欧洲', '美洲'])
    assert.equal(labels(zh).length, labels(vi).length)
  })
})
