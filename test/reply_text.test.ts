import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { textAroundCards } from '../src/renderer/src/utils/replyText'

const titled = (...titles: string[]): { summary: string }[] =>
  titles.map((summary) => ({ summary }))

describe('textAroundCards', () => {
  it('leaves out the lines of the events that have a card', () => {
    const text = [
      'Bạn có 3 lịch vào Thứ Năm 17/12/2026:',
      '• Tập gym (06:00 - 07:00, Thứ Năm 17/12/2026)',
      '• Họp nhóm (09:00 - 10:00, Thứ Năm 17/12/2026)',
      '• Sinh nhật Lan (cả ngày Thứ Năm 17/12/2026)'
    ].join('\n')
    assert.deepEqual(textAroundCards(text, titled('Tập gym', 'Họp nhóm', 'Sinh nhật Lan')), {
      before: 'Bạn có 3 lịch vào Thứ Năm 17/12/2026:',
      after: ''
    })
  })

  it('reads the lines of each language', () => {
    const written = {
      'You have 2 events on Thursday, 17/12/2026:': [
        '• Gym (06:00 - 07:00 on Thursday, 17/12/2026)',
        '• Trip (all day on Thursday, 17/12/2026)'
      ],
      '2026年12月17日星期四有 2 个日程：': [
        '• Gym（2026年12月17日星期四 06:00 - 07:00）',
        '• Trip（2026年12月17日星期四全天）'
      ],
      'Bạn có 2 lịch trong khoảng 17/12/2026 - 19/12/2026:': [
        '• Gym (17/12/2026 22:00 - 18/12/2026 01:00)',
        '• Trip (17/12/2026 - 19/12/2026)'
      ]
    }
    for (const [head, lines] of Object.entries(written)) {
      const text = [head, ...lines].join('\n')
      assert.deepEqual(textAroundCards(text, titled('Gym', 'Trip')), { before: head, after: '' })
    }
  })

  it('keeps what could not be created, however alike its title is', () => {
    const missing = [
      'Nhắc trước 30 phút.',
      'Chưa tạo được:',
      '• Tập gym (06:00 - 07:00, Thứ Bảy 19/12/2026)'
    ].join('\n')
    const text = [
      'Đã tạo 2 lịch:',
      '• Tập gym (06:00 - 07:00, Thứ Năm 17/12/2026)',
      '• Tập gym (06:00 - 07:00, Thứ Sáu 18/12/2026)',
      missing
    ].join('\n')
    assert.deepEqual(textAroundCards(text, titled('Tập gym', 'Tập gym')), {
      before: 'Đã tạo 2 lịch:',
      after: missing
    })
  })

  it('keeps the question behind the list', () => {
    const ask = 'Trả lời "có" để xác nhận hoặc "không" để hủy.'
    const text = [
      'Bạn có chắc muốn xóa 2 lịch sau?',
      '• Họp (09:00 - 10:00, Thứ Năm 17/12/2026)',
      '• Họp (14:00 - 15:00, Thứ Năm 17/12/2026)',
      ask
    ].join('\n')
    assert.deepEqual(textAroundCards(text, titled('Họp', 'Họp')), {
      before: 'Bạn có chắc muốn xóa 2 lịch sau?',
      after: ask
    })
  })

  it('leaves out how many more there are, as these have cards too', () => {
    const line = '• Tập gym (06:00 - 07:00, Thứ Năm 17/12/2026)'
    const events = titled(...Array<string>(12).fill('Tập gym'))
    for (const more of ['… và 2 lịch khác.', '… and 2 more.', '……还有 2 个日程。']) {
      const text = ['Đã tạo 12 lịch:', ...Array<string>(10).fill(line), more].join('\n')
      assert.deepEqual(textAroundCards(text, events), { before: 'Đã tạo 12 lịch:', after: '' })

      const missing = ['Chưa tạo được:', ...Array<string>(10).fill(line), more].join('\n')
      assert.equal(textAroundCards(`${text}\n${missing}`, events).after, missing)
    }
  })

  it('takes a title as a whole, brackets and all', () => {
    const text = [
      'Bạn có 2 lịch:',
      '• Họp (nhóm A) (09:00 - 10:00, Thứ Năm 17/12/2026)',
      '• Họp nhóm (14:00 - 15:00, Thứ Năm 17/12/2026)'
    ].join('\n')
    assert.deepEqual(textAroundCards(text, titled('Họp (nhóm A)', 'Họp nhóm')), {
      before: 'Bạn có 2 lịch:',
      after: ''
    })
    assert.deepEqual(textAroundCards(text, titled('Họp')), { before: text, after: '' })
  })

  it('keeps a line of the list that names an event without a card', () => {
    const other = '• Ăn trưa (12:00 - 13:00, Thứ Năm 17/12/2026)'
    const text = ['Bạn có 2 lịch:', '• Họp (09:00 - 10:00, Thứ Năm 17/12/2026)', other].join('\n')
    assert.deepEqual(textAroundCards(text, titled('Họp')), {
      before: 'Bạn có 2 lịch:',
      after: other
    })
  })

  it('does not touch a reply without such a list', () => {
    for (const text of [
      'Đã tạo lịch "Họp" (09:00 - 10:00, Thứ Năm 17/12/2026). Nhắc trước 30 phút.',
      'Bạn muốn xóa lịch nào?\n1. Họp (09:00 - 10:00, Thứ Năm 17/12/2026)\nBạn bấm chọn nhé.',
      ''
    ]) {
      assert.deepEqual(textAroundCards(text, titled('Họp')), { before: text, after: '' })
      assert.deepEqual(textAroundCards(text, []), { before: text, after: '' })
    }
  })
})
