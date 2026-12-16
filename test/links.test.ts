import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isGoogleMeet, splitLinks, webUrl } from '../src/renderer/src/utils/links'
import { en } from '../src/shared/i18n/en'
import { vi } from '../src/shared/i18n/vi'
import { zh } from '../src/shared/i18n/zh'

const LINK = 'https://www.google.com/calendar/event?eid=YWJjMTIz_ZGVm'

describe('web addresses in a reply', () => {
  it('makes the link of an event its own piece, and the pieces give the message back', () => {
    const message = `Đây là liên kết của lịch "Họp nhóm" (10:00 - 11:00, Thứ Tư 16/12/2026) trên Google Calendar:\n${LINK}`
    const parts = splitLinks(message)
    assert.deepEqual(parts, [
      {
        text: 'Đây là liên kết của lịch "Họp nhóm" (10:00 - 11:00, Thứ Tư 16/12/2026) trên Google Calendar:\n'
      },
      { text: LINK, url: LINK }
    ])
    assert.equal(parts.map((part) => part.text).join(''), message)
  })

  it('finds every address of a list, one per line', () => {
    const message = `Có 2 lịch phù hợp:\n• Họp nhóm (…)\n  ${LINK}1\n• Khám răng (…)\n  ${LINK}2`
    assert.deepEqual(
      splitLinks(message)
        .filter((part) => part.url)
        .map((part) => part.url),
      [`${LINK}1`, `${LINK}2`]
    )
  })

  it('leaves the punctuation that ends the sentence out of the address', () => {
    assert.deepEqual(splitLinks(`Xem ${LINK}. Cảm ơn!`), [
      { text: 'Xem ' },
      { text: LINK, url: LINK },
      { text: '. Cảm ơn!' }
    ])
    assert.deepEqual(splitLinks(`日程链接（${LINK}）。`), [
      { text: '日程链接（' },
      { text: LINK, url: LINK },
      { text: '）。' }
    ])
  })

  it('a message without an address is one piece of text', () => {
    assert.deepEqual(splitLinks('Bạn muốn xem lịch nào?'), [{ text: 'Bạn muốn xem lịch nào?' }])
    assert.deepEqual(splitLinks(''), [])
  })
})

describe('an address that may be opened', () => {
  it('is a web address', () => {
    assert.equal(webUrl(LINK), LINK)
    assert.equal(webUrl('http://localhost:4001/x'), 'http://localhost:4001/x')
  })

  it('is nothing else: no file, script or app address, and no text', () => {
    for (const value of [
      'file:///etc/passwd',
      'javascript:alert(1)',
      'vscode://open',
      'www.google.com',
      'not a link',
      '',
      undefined,
      null
    ]) {
      assert.equal(webUrl(value), undefined, String(value))
    }
  })

  it('is a Google Meet only at the address of Google Meet', () => {
    assert.equal(isGoogleMeet('https://meet.google.com/abc-defg-hij'), true)
    assert.equal(isGoogleMeet('https://zoom.us/j/123?from=meet.google.com'), false)
    assert.equal(isGoogleMeet('https://meet.google.com.example.com/abc'), false)
  })
})

describe('the words for showing an event', () => {
  it('every language names the intent and the link on an event card', () => {
    for (const text of [vi, en, zh]) {
      assert.ok(text.intents.SHOW_EVENT.length > 0)
      assert.ok(text.event.openInGoogle.includes('Google'))
    }
  })
})
