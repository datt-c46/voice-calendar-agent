import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { chineseTokens, englishTokens } from '../src/main/speech/keywords'
import {
  createLocalSpeech,
  MAX_LOCAL_SECONDS,
  SPEECH_SAMPLE_RATE,
  toWords,
  type LocalSpeech,
  type LocalSpeechModels
} from '../src/main/speech/localSpeech'
import { numbersToDigits } from '../src/main/speech/vietnameseNumbers'
import { afterWakePhrase, vietnameseProblem, type HeardWord } from '../src/main/speech/wakePhrase'
import {
  commandWords,
  readHeardSpeech,
  SHORT_COMMAND_WORDS
} from '../src/renderer/src/utils/heardSpeech'
import { AWAKE_IDLE_MS, IdleClock } from '../src/renderer/src/utils/idleClock'
import { END_OF_SPEECH_PAUSE_MS } from '../src/shared/speech'
import { cleanWakePhrase, DEFAULT_WAKE_PHRASES } from '../src/shared/wakePhrase'

const words = (text: string): HeardWord[] =>
  text
    .split(' ')
    .filter(Boolean)
    .map((word, i) => ({ text: word, start: i * 0.3, logProbs: [-0.05] }))

/** What is left of `text` after the wake phrase; null when it is not there. */
const command = (text: string, phrase = DEFAULT_WAKE_PHRASES.vi): string | null => {
  const heard = words(text)
  const after = afterWakePhrase(heard, phrase)
  return after === null
    ? null
    : heard
        .slice(after)
        .map((w) => w.text)
        .join(' ')
}

/** The Vietnamese model always hears `text` (one token per word, 0.3 s apart); the spotter finds its phrase at `spottedAt`. */
function models(text: string, logProb = -0.05, spottedAt: number | null = null): LocalSpeechModels {
  const tokens = text.split(' ').filter(Boolean)
  return {
    vietnamese: {
      isAvailable: () => true,
      load: async () => undefined,
      unload: () => undefined,
      recognize: async () => ({
        tokens: tokens.map((t) => ` ${t}`),
        timestamps: tokens.map((_, i) => 0.4 + i * 0.3),
        logProbs: tokens.map(() => logProb)
      })
    },
    spotter: {
      isAvailable: () => false,
      load: async () => undefined,
      unload: () => undefined,
      endOfPhrase: async () => spottedAt
    },
    keywordTokens: async (_language, phrase) =>
      phrase === 'unusable' ? { problem: 'unknown-word' } : { tokens: phrase }
  }
}
const hears = (text: string, logProb?: number): LocalSpeech =>
  createLocalSpeech(models(text, logProb))
const seconds = (s: number): Float32Array => new Float32Array(Math.round(s * SPEECH_SAMPLE_RATE))
/** A recording as the microphone side cuts it: `s` seconds up to the last sound, then the pause that ended it. */
const recorded = (s: number): Float32Array => seconds(s + END_OF_SPEECH_PAUSE_MS / 1000)

describe('wake phrase', () => {
  it('is found alone, with fillers, and before a command in one breath', () => {
    assert.equal(command('CHÀO TRỢ LÝ'), '')
    assert.equal(command('CHÀO TRỢ LÝ ƠI'), '')
    assert.equal(command('CHÀO TRỢ LÝ NGÀY MAI TÔI CÓ LỊCH GÌ'), 'NGÀY MAI TÔI CÓ LỊCH GÌ')
    assert.equal(command('Ê CHÀO TRỢ LÝ À XÓA LỊCH HỌP'), 'XÓA LỊCH HỌP')
    assert.equal(command('thế nhé mai gặp chào trợ lý đặt lịch họp'), 'đặt lịch họp')
  })

  it('accepts what the small model writes for it', () => {
    for (const heard of ['TRÀO TRỢ LÝ', 'CHÁU TRỞ LÝ', 'CHÀO CHỞ LÝ', 'TRỢ LÝ ƠI', 'TRỢ LÝ'])
      assert.equal(command(heard), '', heard)
    assert.equal(command('TRỢ LÝ ĐẶT LỊCH HỌP'), 'ĐẶT LỊCH HỌP')
    // The first syllable is easily heard wrong: something like it does when the rest is right.
    for (const first of ['CAO', 'SAO', 'CHO', 'CẢ', 'TRÒ'])
      assert.equal(command(`${first} TRỢ LÝ KIỂU NÀY`), 'KIỂU NÀY', first)
    // The phrase of earlier versions.
    assert.equal(command('NÀY TRỢ LÝ'), '')
    assert.equal(command('NÀY TRỢ LÝ NGÀY MAI CÓ LỊCH GÌ'), 'NGÀY MAI CÓ LỊCH GÌ')
  })

  it('takes one last syllable that starts with a vowel for "ơi" heard badly', () => {
    for (const heard of ['CHÀO TRỢ LÝ Ở', 'CHÀO TRỢ LÝ ẨN', 'CHÀO TRỢ LÝ ƠI ƠN', 'TRỢ LÝ Ở'])
      assert.equal(command(heard), '', heard)
    assert.equal(command('CHÀO TRỢ LÝ CÓ'), 'CÓ')
    assert.equal(command('CHÀO TRỢ LÝ HỦY'), 'HỦY')
    assert.equal(command('CHÀO TRỢ LÝ ĂN TRƯA LÚC MƯỜI HAI GIỜ'), 'ĂN TRƯA LÚC MƯỜI HAI GIỜ')
  })

  it('ignores people talking about an assistant, and everything else', () => {
    for (const other of [
      'TRỢ LÝ CỦA ANH NAM VỪA GỌI ĐIỆN',
      'CÔ ẤY LÀM TRỢ LÝ GIÁM ĐỐC',
      'TÔI CẦN MỘT TRỢ LÝ MỚI',
      'NGÀY MAI TÔI CÓ LỊCH GÌ',
      'TÌM TRỢ LÝ GIÁM ĐỐC',
      'CẦN TRỢ LÝ',
      'NHÀ TRỌ LÝ TƯỞNG CHO SINH VIÊN',
      'CHÀO CHỊ LÝ CHỊ KHỎE KHÔNG',
      'XIN CHÀO MỌI NGƯỜI',
      'CHO TÔI HỎI LÝ DO',
      'CHÀO TRỢ',
      ''
    ])
      assert.equal(command(other), null, other)
  })

  it('can be any phrase, heard the same way', () => {
    assert.equal(command('TRỢ LÝ ƠI ĐẶT LỊCH HỌP', 'Trợ lý ơi'), 'ĐẶT LỊCH HỌP')
    assert.equal(command('CHỢ LÍ ƠI', 'Trợ lý ơi'), '')
    assert.equal(command('XIN CHÀO LỊCH MAI CÓ GÌ', 'Xin chào lịch'), 'MAI CÓ GÌ')
    // Only what the assistant is called wakes it without the first syllable.
    assert.equal(command('CHÀO BẠN', 'Xin chào bạn'), null)
    // The default phrase stops working once another one is chosen.
    assert.equal(command('CHÀO TRỢ LÝ ĐẶT LỊCH HỌP', 'Xin chào lịch'), null)
  })

  it('explains why a phrase cannot be used', () => {
    assert.equal(vietnameseProblem('Này trợ lý'), null)
    assert.equal(vietnameseProblem('  này,  Trợ lý!'), null)
    assert.equal(vietnameseProblem('Trợ lý'), 'too-short')
    assert.equal(vietnameseProblem('một hai ba bốn năm sáu bảy'), 'too-long')
    for (const foreign of ['Hey Jarvis nhé', '你好日历', 'trợ lý số 1', ''])
      assert.equal(vietnameseProblem(foreign), 'wrong-script', foreign)
    assert.equal(cleanWakePhrase('  Hey,   calendar!! '), 'Hey calendar')
  })
})

describe('sounds of an English or Chinese phrase', () => {
  const dictionary = [
    'HEY HH EY1',
    'CALENDAR K AE1 L AH0 N D ER0',
    "LET'S L EH1 T S",
    'CALENDARS K AE1 L AH0 N D ER0 Z'
  ].join('\n')
  const sounds = new Set('n ǐ h ǎo r ì l x iǎo'.split(' '))

  it('reads English words from the pronunciation list', () => {
    assert.deepEqual(englishTokens('Hey, calendar!', dictionary), {
      tokens: 'HH EY1 K AE1 L AH0 N D ER0'
    })
    assert.deepEqual(englishTokens('let’s hey calendar', dictionary), {
      tokens: 'L EH1 T S HH EY1 K AE1 L AH0 N D ER0'
    })
    assert.deepEqual(englishTokens('hey hey', dictionary), { problem: 'too-short' })
    // The default phrase also as the model writes it in a noisy room, each way on a line of its own.
    const hiAgent = englishTokens(DEFAULT_WAKE_PHRASES.en, dictionary)
    assert.ok('tokens' in hiAgent)
    assert.deepEqual(hiAgent.tokens.split('\n').slice(0, 2), [
      'HH AY1 EY1 JH AH0 N',
      'h ǎi y ī zh èn'
    ])
    assert.deepEqual(englishTokens('hey zyxcal', dictionary), { problem: 'unknown-word' })
    assert.deepEqual(englishTokens('hey '.repeat(7), dictionary), { problem: 'too-long' })
    for (const other of ['Này trợ lý', '你好日历', 'hey .* calendar', ''])
      assert.deepEqual(englishTokens(other, dictionary), { problem: 'wrong-script' }, other)
  })

  it('reads Chinese characters as pinyin', () => {
    assert.deepEqual(chineseTokens('你好日历', sounds), { tokens: 'n ǐ h ǎo r ì l ì' })
    assert.deepEqual(chineseTokens('你好，日历！', sounds), { tokens: 'n ǐ h ǎo r ì l ì' })
    assert.deepEqual(chineseTokens('你好', sounds), { problem: 'too-short' })
    assert.deepEqual(chineseTokens('你好你好你好你', sounds), { problem: 'too-long' })
    assert.deepEqual(chineseTokens('你好助手', sounds), { problem: 'unknown-word' })
    for (const other of ['Hey calendar', '你好 calendar', ''])
      assert.deepEqual(chineseTokens(other, sounds), { problem: 'wrong-script' }, other)
  })
})

describe('numbersToDigits', () => {
  it('writes times, dates and weekdays with digits', () => {
    for (const [spoken, expected] of [
      ['ĐẶT LỊCH HỌP LÚC BA GIỜ CHIỀU THỨ SÁU', 'đặt lịch họp lúc 3 giờ chiều thứ 6'],
      ['chín giờ rưỡi sáng mai', '9 giờ rưỡi sáng mai'],
      ['mười giờ ba mươi phút', '10 giờ 30 phút'],
      ['mười lăm giờ', '15 giờ'],
      ['hai mươi mốt giờ ngày hai mươi tư tháng mười hai', '21 giờ ngày 24 tháng 12'],
      ['tám giờ kém năm', '8 giờ kém 5'],
      ['xóa số hai', 'xóa số 2']
    ])
      assert.equal(numbersToDigits(spoken), expected)
  })

  it('keeps the words that only look like numbers', () => {
    for (const text of ['tạo một cuộc họp', 'gọi cho ba mẹ', 'mai tôi có lịch gì không', 'năm mới'])
      assert.equal(numbersToDigits(text), text)
  })
})

describe('createLocalSpeech', () => {
  it('returns the command after the wake phrase and where it starts', async () => {
    const heard = await hears('CHÀO TRỢ LÝ DỜI LỊCH HỌP SANG CHÍN GIỜ SÁNG THỨ HAI').listen(
      seconds(5)
    )
    assert.deepEqual(heard, {
      wake: true,
      command: true,
      text: 'Dời lịch họp sang 9 giờ sáng thứ 2',
      // "DỜI" starts at 0.4 + 3 × 0.3 = 1.3 s; a little before it is kept.
      startSample: Math.round(1.15 * SPEECH_SAMPLE_RATE)
    })
  })

  it('reads "rời" as "dời" only where a command starts', async () => {
    const at = async (text: string): Promise<string | null> =>
      (await hears(text).listen(seconds(4))).text
    assert.equal(await at('RỜI LỊCH HỌP SANG CHIỀU MAI'), 'Dời lịch họp sang chiều mai')
    assert.equal(await at('ĐẶT LỊCH RỜI BẾN TỐI MAI'), 'Đặt lịch rời bến tối mai')
  })

  it('leaves sounds the Vietnamese model cannot place to the server', async () => {
    const heard = await hears('WOW HAPTOMATRO', -0.6).listen(seconds(3))
    assert.deepEqual(heard, { wake: false, command: true, text: null, startSample: 0 })
  })

  it('takes the tail of the wake phrase for nothing, and a word after it for a command', async () => {
    // "HỪM" starts at 1.3 s, where the sound ends and the pause begins: too little of it for a word.
    const tail = await hears('CHÀO TRỢ LÝ HỪM', -0.6).listen(recorded(1.3))
    assert.deepEqual([tail.wake, tail.command], [true, false])
    // 0.3 s of it: a word the small model is not sure of, so the server has to hear it.
    const word = await hears('CHÀO TRỢ LÝ HỪM', -0.6).listen(recorded(1.6))
    assert.deepEqual([word.wake, word.command, word.text], [true, true, null])
  })

  it('leaves silence and very long speech to the server', async () => {
    const silence = await hears('').listen(seconds(1))
    assert.deepEqual(silence, { wake: false, command: true, text: null, startSample: 0 })
    const long = await hears('MAI TÔI CÓ LỊCH GÌ').listen(seconds(MAX_LOCAL_SECONDS + 1))
    assert.deepEqual([long.command, long.text], [true, null])
  })

  it('only looks for the phrase in English and Chinese; the server hears the command', async () => {
    const found = createLocalSpeech(models('CHÀO TRỢ LÝ MAI CÓ LỊCH GÌ', -0.05, 1))
    for (const [language, phrase, commandAt] of [
      ['en', 'Hey calendar', 1],
      ['zh', '你好日历', 1.04] // the end of 历 is not part of the command
    ] as const) {
      found.use(language, phrase)
      assert.deepEqual(await found.listen(seconds(3)), {
        wake: true,
        command: true,
        text: null,
        startSample: Math.round(commandAt * SPEECH_SAMPLE_RATE)
      })
      // The phrase alone: its last sound and the pause that ended the recording.
      const alone = await found.listen(recorded(1.15))
      assert.deepEqual([alone.wake, alone.command], [true, false])
      // A one-word answer in the same breath ("yes", "好的") is a command.
      const answer = await found.listen(recorded(1.4))
      assert.deepEqual([answer.wake, answer.command], [true, true])
    }
    const other = createLocalSpeech(models('CHÀO TRỢ LÝ', -0.05, null))
    other.use('en', 'Hey calendar')
    assert.deepEqual(await other.listen(seconds(3)), {
      wake: false,
      command: true,
      text: null,
      startSample: 0
    })
  })

  it('answers for the model of the language in use, and checks a phrase for any language', async () => {
    const speech = hears('')
    assert.equal(speech.isAvailable(), true)
    speech.use('en', 'Hey calendar')
    assert.equal(speech.isAvailable(), false)
    assert.equal(await speech.check('vi', 'Trợ lý'), 'too-short')
    assert.equal(await speech.check('en', 'unusable'), 'unknown-word')
    assert.equal(await speech.check('zh', '你好日历'), null)
  })

  it('keeps only the model of the language in use', async () => {
    const steps: string[] = []
    const base = models('')
    const speech = createLocalSpeech({
      ...base,
      vietnamese: {
        ...base.vietnamese,
        load: async () => void steps.push('load vi'),
        unload: () => void steps.push('unload vi')
      },
      spotter: {
        ...base.spotter,
        load: async (tokens) => void steps.push(`load ${tokens}`),
        unload: () => void steps.push('unload spotter')
      }
    })
    for (const [language, phrase] of [
      ['vi', 'Này trợ lý'],
      ['en', 'Hey calendar'],
      ['zh', '你好日历']
    ] as const) {
      speech.use(language, phrase)
      await speech.warmUp()
    }
    assert.deepEqual(steps, [
      'unload spotter',
      'load vi',
      'unload vi',
      'load Hey calendar',
      'unload vi',
      'load 你好日历'
    ])
  })

  it('falls back to the default phrase when the saved one cannot be used', async () => {
    const looked: string[] = []
    const base = models('')
    const speech = createLocalSpeech({
      ...base,
      spotter: {
        ...base.spotter,
        endOfPhrase: async (_samples, tokens) => {
          looked.push(tokens)
          return null
        }
      }
    })
    speech.use('en', 'unusable')
    await speech.listen(seconds(2))
    assert.deepEqual(looked, [DEFAULT_WAKE_PHRASES.en])
  })

  it('joins the pieces of a word', () => {
    const heard = toWords({
      tokens: [' NGH', 'IÊN', ' CỨU'],
      timestamps: [0.1, 0.2, 0.5],
      logProbs: [-0.1, -0.2, -0.3]
    })
    assert.deepEqual(heard, [
      { text: 'NGHIÊN', start: 0.1, logProbs: [-0.1, -0.2] },
      { text: 'CỨU', start: 0.5, logProbs: [-0.3] }
    ])
  })
})

describe('readHeardSpeech', () => {
  const audio = Float32Array.from({ length: 10 }, (_, i) => i)
  const local = { wake: true, command: true, text: 'Mai có lịch gì', startSample: 4 }

  it('keeps the on-device text and only what follows the wake phrase', () => {
    const heard = readHeardSpeech(audio, local)
    assert.equal(heard.text, 'Mai có lịch gì')
    assert.deepEqual([...(heard.audio ?? [])], [4, 5, 6, 7, 8, 9])
    assert.equal(readHeardSpeech(audio, { ...local, text: null }).text, null)
  })

  it('has no command when only the wake phrase was said', () => {
    const heard = readHeardSpeech(audio, {
      wake: true,
      command: false,
      text: null,
      startSample: 0
    })
    assert.deepEqual(heard, { wake: true, text: null, audio: null })
  })

  it('leaves everything to the server without the on-device model', () => {
    assert.deepEqual(readHeardSpeech(audio, null), { wake: false, text: null, audio })
  })
})

describe('commandWords', () => {
  const server =
    (text: string, asked: string[] = []) =>
    async () => {
      asked.push('server')
      return { text, language: 'vi' as const }
    }
  const down = async (): Promise<never> => {
    throw new Error('STT_UNAVAILABLE')
  }

  it('uses one or two words of the on-device model as they are, without asking the server', async () => {
    for (const text of ['Có', 'Đồng ý', '  Hủy  ']) {
      const asked: string[] = []
      const words = await commandWords({ text }, server('Mở toang', asked))
      assert.deepEqual([words, asked], [{ text: text.trim(), by: 'device' }, []])
    }
    assert.equal(SHORT_COMMAND_WORDS, 2)
  })

  it('has the server write down anything longer, and anything the on-device model is not sure of', async () => {
    const written = { text: 'Ngày mai tôi có lịch gì?', language: 'vi', by: 'server' }
    assert.deepEqual(
      await commandWords(
        { text: 'Ngày mai thôi cống lịch diễn' },
        server(' Ngày mai tôi có lịch gì? ')
      ),
      written
    )
    assert.deepEqual(
      await commandWords({ text: null }, server('Ngày mai tôi có lịch gì?')),
      written
    )
  })

  it('falls back on the on-device text when the server cannot tell', async () => {
    const own = { text: 'Xóa lịch họp chiều nay', by: 'device' }
    assert.deepEqual(await commandWords({ text: own.text }, down), own)
    assert.deepEqual(await commandWords({ text: own.text }, server('  ')), own)
  })

  it('has nothing to fall back on without that text', async () => {
    await assert.rejects(commandWords({ text: null }, down), /STT_UNAVAILABLE/)
    assert.deepEqual(await commandWords({ text: null }, server('')), {
      text: '',
      language: 'vi',
      by: 'server'
    })
  })
})

describe('IdleClock', () => {
  it('expires after 30 s without use', () => {
    const clock = new IdleClock()
    clock.restart(0)
    assert.equal(clock.tick(AWAKE_IDLE_MS - 1, false), false)
    assert.equal(clock.tick(AWAKE_IDLE_MS, false), true)
  })

  it('does not count the time the assistant works or speaks, and starts over after a command', () => {
    const clock = new IdleClock(1000)
    clock.restart(0)
    assert.equal(clock.tick(600, false), false)
    assert.equal(clock.tick(60_000, true), false)
    assert.equal(clock.tick(60_300, false), false)
    assert.equal(clock.tick(60_400, false), true)
    clock.restart(60_400)
    assert.equal(clock.tick(61_000, false), false)
  })

  it('takes the limit in use at the moment: it can change while the assistant listens', () => {
    const clock = new IdleClock()
    clock.restart(0)
    assert.equal(clock.tick(20_000, false, 60_000), false)
    assert.equal(clock.tick(20_500, false, 15_000), true)
  })
})
