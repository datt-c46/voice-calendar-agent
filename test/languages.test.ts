import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { SentenceBuffer } from '../src/renderer/src/services/streaming/sentenceBuffer'
import { formatAgentResponse } from '../src/renderer/src/services/tts/responseFormatter'
import { splitIntoSentences } from '../src/renderer/src/services/tts/sentenceSplitter'
import { formatEventDate, formatEventTime } from '../src/renderer/src/utils/eventFormat'
import { intentLabel } from '../src/renderer/src/utils/intentLabel'
import {
  languageOfSystem,
  onWakePhraseChange,
  savedLanguage,
  storedLanguage,
  saveLanguage,
  saveWakePhrase,
  wakePhraseOf
} from '../src/renderer/src/utils/preferences'
import { describeError } from '../src/shared/errors'
import { getLang, isLang, LANGUAGES, onLangChange, setLang, text } from '../src/shared/i18n'
import { en } from '../src/shared/i18n/en'
import { vi } from '../src/shared/i18n/vi'
import { zh } from '../src/shared/i18n/zh'

/** Every text of a language, with its path; texts that are functions are called with sample values. */
function texts(node: unknown, path = ''): [string, string][] {
  if (typeof node === 'string') return [[path, node]]
  if (typeof node === 'function') return [[path, String(node('2', '3', '4'))]]
  if (Array.isArray(node)) return node.flatMap((item, i) => texts(item, `${path}[${i}]`))
  return Object.entries(node as object).flatMap(([key, value]) => texts(value, `${path}.${key}`))
}

afterEach(() => setLang('vi'))

describe('texts', () => {
  const VIETNAMESE = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i

  it('exist in all three languages, none empty', () => {
    const paths = texts(vi).map(([path]) => path)
    for (const messages of [en, zh]) {
      assert.deepEqual(
        texts(messages)
          .map(([path]) => path)
          .sort(),
        [...paths].sort()
      )
    }
    for (const messages of [vi, en, zh])
      for (const [path, value] of texts(messages)) assert.ok(value.trim() !== '', path)
  })

  it('leave no Vietnamese in the other languages, and are written in Chinese for Chinese', () => {
    for (const messages of [en, zh])
      for (const [path, value] of texts(messages)) assert.doesNotMatch(value, VIETNAMESE, path)
    const chinese = texts(zh).filter(([, value]) => /\p{Script=Han}/u.test(value))
    assert.ok(chinese.length > texts(zh).length * 0.9)
  })

  it('follow the chosen language everywhere', () => {
    const seen: string[] = []
    const stop = onLangChange(() => seen.push(getLang()))
    for (const { id } of LANGUAGES) setLang(id)
    setLang('zh') // no change, no signal
    stop()
    setLang('en')
    assert.deepEqual(seen, ['en', 'zh'])
    assert.equal(text(), en)
    assert.equal(intentLabel('CREATE_EVENT'), en.intents.CREATE_EVENT)
    assert.equal(describeError('RATE_LIMITED'), en.errors.RATE_LIMITED)
  })

  it('knows only the three languages', () => {
    for (const lang of ['vi', 'en', 'zh']) assert.equal(isLang(lang), true)
    for (const other of ['auto', 'fr', '', 'toString', null, undefined, 1])
      assert.equal(isLang(other), false, String(other))
  })
})

describe('dates and speech in each language', () => {
  it('writes dates the local way', () => {
    const at = '2026-11-06T15:00:00+07:00'
    const shown = LANGUAGES.map(({ id }) => {
      setLang(id)
      return [formatEventTime(at, 'Asia/Bangkok'), formatEventDate('2026-11-06')]
    })
    assert.deepEqual(
      shown.map(([time]) => time.split(' • ')[0]),
      ['15:00', '15:00', '15:00']
    )
    assert.equal(shown[0][1], '06/11/2026')
    assert.equal(new Set(shown.map(([, date]) => date)).size, 3)
    for (const [time, date] of shown) assert.equal(time.split(' • ')[1], date)
  })

  it('reads a time range with the word of the language', () => {
    const spoken = LANGUAGES.map(({ id }) => {
      setLang(id)
      return formatAgentResponse('Standup 09:00 - 09:30').ttsText
    })
    assert.equal(spoken[0], 'Standup 09:00 đến 09:30.')
    assert.equal(spoken[1], 'Standup 09:00 to 09:30.')
    assert.equal(spoken[2], `Standup 09:00 ${zh.voice.to} 09:30.`)
  })

  it('spells what the Vietnamese voice would say wrong, only for the voice', () => {
    setLang('vi')
    const { uiText, ttsText } = formatAgentResponse('Micro đang bật. Bấm vào micro để tắt.')
    assert.equal(uiText, 'Micro đang bật. Bấm vào micro để tắt.')
    assert.equal(ttsText, 'mi crô đang bật. Bấm vào mi crô để tắt.')
    // "AI" the way it is said here; the word "ai" (who) stays as it is.
    assert.equal(
      formatAgentResponse('Hãy chọn AI cho trợ lý. Ai cũng dùng được.').ttsText,
      'Hãy chọn ây ai cho trợ lý. Ai cũng dùng được.'
    )
    setLang('en')
    assert.equal(formatAgentResponse('A micro test.').ttsText, 'A micro test.')
  })

  it('splits Chinese sentences, which have no space between them', () => {
    assert.deepEqual(splitIntoSentences('明天有两个会议。第一个在9:30！还要新建吗？好的'), [
      '明天有两个会议。',
      '第一个在9:30！',
      '还要新建吗？',
      '好的'
    ])
    assert.deepEqual(splitIntoSentences('他说“好的。”然后走了。'), ['他说“好的。”然后走了。'])
    const buffer = new SentenceBuffer()
    assert.deepEqual(buffer.append('明天有会'), [])
    assert.deepEqual(buffer.append('议。第二'), ['明天有会议。'])
    assert.deepEqual(buffer.append('个在下午。'), ['第二个在下午。'])
  })
})

describe('saved preferences', () => {
  const globals = globalThis as { window?: unknown }
  let stored: Map<string, string>

  beforeEach(() => {
    stored = new Map()
    globals.window = {
      localStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => void stored.set(key, value)
      }
    }
  })
  afterEach(() => {
    delete globals.window
  })

  it('start in Vietnamese and keep the chosen language', () => {
    assert.equal(savedLanguage(), 'vi')
    saveLanguage('zh')
    assert.equal(savedLanguage(), 'zh')
    assert.equal(getLang(), 'zh')
    stored.set('voice-calendar-language', 'klingon')
    assert.equal(savedLanguage(), 'vi')
  })

  it('tell a language never chosen from Vietnamese chosen', () => {
    assert.equal(storedLanguage(), null)
    saveLanguage('vi')
    assert.equal(storedLanguage(), 'vi')
    stored.set('voice-calendar-language', 'fr')
    assert.equal(storedLanguage(), null)
  })

  it('offer the language of the computer first, when the app speaks it', () => {
    assert.equal(languageOfSystem(['en-US', 'vi']), 'en')
    assert.equal(languageOfSystem(['fr-FR', 'zh-Hans-CN', 'en']), 'zh')
    assert.equal(languageOfSystem(['VI-vn']), 'vi')
    assert.equal(languageOfSystem(['zh_TW']), 'zh')
    for (const none of [[], ['fr', 'de-DE'], [''], ['english']])
      assert.equal(languageOfSystem(none), null, JSON.stringify(none))
  })

  it('keep one wake phrase per language', () => {
    let changes = 0
    const stop = onWakePhraseChange(() => changes++)
    assert.equal(wakePhraseOf('vi'), 'Chào trợ lý')
    saveWakePhrase('vi', '  Trợ lý   ơi! ')
    assert.equal(wakePhraseOf('vi'), 'Trợ lý ơi')
    assert.equal(wakePhraseOf('en'), 'Hi agent')
    saveWakePhrase('en', 'Okay calendar')
    assert.deepEqual(
      [wakePhraseOf('vi'), wakePhraseOf('en'), wakePhraseOf('zh')],
      ['Trợ lý ơi', 'Okay calendar', '你好日历']
    )
    saveWakePhrase('vi', 'Chào trợ lý')
    assert.equal(wakePhraseOf('vi'), 'Chào trợ lý')
    assert.equal(changes, 3)
    stop()
  })

  it('ignore damaged storage', () => {
    for (const damaged of ['{', 'null', '[]', '{"vi":5,"fr":"Salut"}']) {
      stored.set('voice-calendar-wake-phrases', damaged)
      assert.equal(wakePhraseOf('vi'), 'Chào trợ lý', damaged)
    }
  })
})
