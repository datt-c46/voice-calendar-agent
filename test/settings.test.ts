import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import type { UserSettings } from '../src/shared/backend'
import { setLang, text } from '../src/shared/i18n'
import { openMicrophone } from '../src/renderer/src/utils/audioInput'
import { AccountSettings, checkedSettings } from '../src/renderer/src/utils/accountSettings'
import {
  ANY_ACCOUNT,
  claimLanguage,
  DEFAULT_DEVICE_SETTINGS,
  deviceSettings,
  languageGoesTo,
  languageIsFor,
  languageSent,
  onDeviceSettingsChange,
  resetDeviceSettings,
  saveDeviceSettings
} from '../src/renderer/src/utils/deviceSettings'
import {
  onWakePhraseChange,
  resetWakePhrases,
  saveWakePhrase,
  wakePhraseOf
} from '../src/renderer/src/utils/preferences'
import {
  enginePatch,
  engineOf,
  geminiState,
  languagePatch,
  voiceName,
  voicesFor,
  voicesOfEngine
} from '../src/renderer/src/utils/voices'

const globals = globalThis as { window?: unknown }
let stored: Map<string, string>

beforeEach(() => {
  stored = new Map()
  globals.window = {
    localStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key)
    }
  }
})
afterEach(() => {
  delete globals.window
  setLang('vi')
})

describe('settings of this machine', () => {
  it('start with the defaults, and keep what was chosen', () => {
    assert.deepEqual(deviceSettings(), DEFAULT_DEVICE_SETTINGS)
    saveDeviceSettings({ theme: 'dark', speechRate: 1.25, shortcut: 'CommandOrControl+Alt+L' })
    saveDeviceSettings({ alwaysOnTop: true })
    assert.deepEqual(deviceSettings(), {
      ...DEFAULT_DEVICE_SETTINGS,
      theme: 'dark',
      speechRate: 1.25,
      shortcut: 'CommandOrControl+Alt+L',
      alwaysOnTop: true
    })
  })

  it('take over the theme and the wake switch of older versions', () => {
    stored.set('voice-calendar-theme', 'dark')
    stored.set('voice-calendar-wake-phrase', 'on')
    assert.equal(deviceSettings().theme, 'dark')
    assert.equal(deviceSettings().wakeEnabled, true)
    saveDeviceSettings({ theme: 'system' })
    assert.equal(deviceSettings().theme, 'system')
    assert.equal(deviceSettings().wakeEnabled, true)
  })

  it('lose only the values that cannot be used', () => {
    const bad = {
      theme: 'pink',
      textSize: 500,
      speechRate: 9,
      speechVolume: '1',
      speakerId: 7,
      soundVolume: 60,
      touchSounds: 1,
      shortcut: 'F1',
      awakeSeconds: 31,
      wakeEnabled: 'on',
      toString: true
    }
    stored.set('voice-calendar-device', JSON.stringify({ ...bad, chimes: false, speak: 'never' }))
    assert.deepEqual(deviceSettings(), {
      ...DEFAULT_DEVICE_SETTINGS,
      chimes: false,
      speak: 'never'
    })
    for (const damaged of ['{', 'null', '[]', '"dark"']) {
      stored.set('voice-calendar-device', damaged)
      assert.deepEqual(deviceSettings(), DEFAULT_DEVICE_SETTINGS, damaged)
    }
  })

  it('forget where older versions showed the list of conversations, and keep the folded cards', () => {
    stored.set('voice-calendar-device', JSON.stringify({ sidebar: false, folded: ['agenda'] }))
    assert.deepEqual(deviceSettings(), { ...DEFAULT_DEVICE_SETTINGS, folded: ['agenda'] })
    assert.equal(Object.hasOwn(deviceSettings(), 'sidebar'), false)
    saveDeviceSettings({ chimes: false })
    const kept = JSON.parse(stored.get('voice-calendar-device') ?? '{}')
    assert.deepEqual([kept.sidebar, kept.folded, kept.chimes], [undefined, ['agenda'], false])
  })

  it('are the same object until something changes, and tell who listens', () => {
    let changes = 0
    const stop = onDeviceSettingsChange(() => changes++)
    assert.equal(deviceSettings(), deviceSettings())
    const before = deviceSettings()
    saveDeviceSettings({ chimes: false })
    assert.notEqual(deviceSettings(), before)
    stop()
    saveDeviceSettings({ chimes: true })
    assert.equal(changes, 1)
  })

  it('go back to the defaults, whatever older versions stored', () => {
    stored.set('voice-calendar-theme', 'dark')
    stored.set('voice-calendar-wake-phrase', 'on')
    saveDeviceSettings({ speak: 'never', microphoneId: 'usb' })
    resetDeviceSettings()
    assert.deepEqual(deviceSettings(), {
      ...DEFAULT_DEVICE_SETTINGS,
      tourSeen: true,
      languageChosen: true
    })
  })

  it('ask for the language at the first start only, and keep one still to be saved with an account', () => {
    assert.deepEqual(
      [DEFAULT_DEVICE_SETTINGS.languageChosen, DEFAULT_DEVICE_SETTINGS.languageToAccount],
      [false, null]
    )
    // Chosen while signed out: for whoever signs in next.
    saveDeviceSettings({ languageChosen: true, languageToAccount: ANY_ACCOUNT })
    assert.deepEqual([languageIsFor('a@example.com'), languageIsFor('b@example.com')], [true, true])
    // Chosen while signed in: for that account only.
    saveDeviceSettings({ languageToAccount: 'a@example.com' })
    assert.deepEqual(
      [languageIsFor('a@example.com'), languageIsFor('b@example.com')],
      [true, false]
    )
    resetDeviceSettings()
    assert.deepEqual(
      [deviceSettings().languageChosen, deviceSettings().languageToAccount],
      [true, 'a@example.com']
    )
    saveDeviceSettings({ languageToAccount: null })
    assert.equal(languageIsFor('a@example.com'), false)
    for (const damaged of ['"yes"', '1', 'null']) {
      stored.set('voice-calendar-device', `{"languageChosen":${damaged}}`)
      assert.equal(deviceSettings().languageChosen, false, damaged)
    }
    for (const damaged of ['1', 'true', '{}', `"${'x'.repeat(201)}"`]) {
      stored.set('voice-calendar-device', `{"languageToAccount":${damaged}}`)
      assert.equal(deviceSettings().languageToAccount, null, damaged)
    }
  })

  it('send a language chosen in the picker to one account only, the one it was chosen for', () => {
    const target = (): string | null => deviceSettings().languageToAccount
    // Chosen while signed out: the first account to sign in takes it, also when the server cannot take it then.
    saveDeviceSettings({ languageChosen: true, languageToAccount: ANY_ACCOUNT })
    claimLanguage('a@example.com')
    assert.equal(target(), 'a@example.com')
    claimLanguage('b@example.com')
    assert.equal(target(), 'a@example.com')
    // Another account signs in before it went: that one keeps its own language, and the choice is given up.
    assert.equal(languageGoesTo('b@example.com'), false)
    assert.equal(target(), null)
    // Its own account gets it, over the language it had; then there is nothing more to send.
    saveDeviceSettings({ languageToAccount: 'a@example.com' })
    assert.equal(languageGoesTo('a@example.com'), true)
    assert.equal(target(), 'a@example.com')
    languageSent('b@example.com')
    assert.equal(target(), 'a@example.com')
    languageSent('a@example.com')
    assert.equal(target(), null)
    // Nothing chosen: every account keeps its own.
    claimLanguage('a@example.com')
    assert.deepEqual([target(), languageGoesTo('a@example.com')], [null, false])
  })

  it('work where nothing can be stored', () => {
    delete globals.window
    assert.deepEqual(deviceSettings(), DEFAULT_DEVICE_SETTINGS)
  })

  it('give back the default wake phrase of every language', () => {
    let changes = 0
    const stop = onWakePhraseChange(() => changes++)
    saveWakePhrase('vi', 'Trợ lý ơi')
    saveWakePhrase('en', 'Okay calendar')
    resetWakePhrases()
    stop()
    assert.deepEqual([wakePhraseOf('vi'), wakePhraseOf('en')], ['Chào trợ lý', 'Hi agent'])
    assert.equal(changes, 3)
  })

  it('remembers the folded cards, and forgets a list it does not know', () => {
    saveDeviceSettings({ folded: ['voice', 'agenda'] })
    assert.deepEqual(deviceSettings().folded, ['voice', 'agenda'])
    for (const folded of [['voice', 'weather'], 'voice', null, [1]]) {
      stored.set('voice-calendar-device', JSON.stringify({ folded, theme: 'dark' }))
      assert.deepEqual(deviceSettings().folded, [])
      assert.equal(deviceSettings().theme, 'dark')
    }
  })
})

describe('the chosen microphone', () => {
  const PROCESSING = { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
  /** Opens it with only these microphones connected; returns what was asked for, request by request. */
  async function opened(connected: string[], error = 'OverconstrainedError'): Promise<unknown[]> {
    const requests: unknown[] = []
    await openMicrophone({
      getUserMedia: async (constraints) => {
        const audio = constraints?.audio as MediaTrackConstraints
        requests.push(audio)
        const wanted = (audio.deviceId as ConstrainDOMStringParameters | undefined)?.exact
        if (wanted && !connected.includes(String(wanted)))
          throw Object.assign(new Error('refused'), { name: error })
        return {} as MediaStream
      }
    })
    return requests
  }

  it('is the one of the system until another is chosen', async () => {
    assert.deepEqual(await opened([]), [PROCESSING])
  })

  it('is opened with the chosen processing', async () => {
    saveDeviceSettings({ microphoneId: 'usb', noiseSuppression: false, autoGain: false })
    assert.deepEqual(await opened(['usb']), [
      {
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: false,
        deviceId: { exact: 'usb' }
      }
    ])
  })

  it('gives way to the default once it is unplugged, but not when it is only busy', async () => {
    saveDeviceSettings({ microphoneId: 'usb' })
    assert.deepEqual(await opened([]), [{ ...PROCESSING, deviceId: { exact: 'usb' } }, PROCESSING])
    await assert.rejects(opened([], 'NotReadableError'), { name: 'NotReadableError' })
  })
})

const SETTINGS: UserSettings = {
  timeZone: 'Asia/Bangkok',
  language: 'vi',
  ttsVoiceId: null,
  requireConfirmation: true,
  defaultEventMinutes: 60
}

const turn = (): Promise<void> => new Promise((done) => setImmediate(done))

/** A server that answers when the test says so. */
function slowServer(): {
  settings: AccountSettings
  sent: Partial<UserSettings>[]
  saved: Partial<UserSettings>[]
  /** Answers the request on its way, then lets some time pass: enough for the next request. */
  answer: (error?: string, passMs?: number) => Promise<void>
} {
  let server = SETTINGS
  const sent: Partial<UserSettings>[] = []
  const saved: Partial<UserSettings>[] = []
  let settle: ((error?: string) => void) | undefined
  const settings = new AccountSettings(SETTINGS, {
    send: (patch) =>
      new Promise((resolve, reject) => {
        sent.push(patch)
        settle = (error) => {
          if (error) return reject(new Error(error))
          server = { ...server, ...patch }
          resolve(server)
        }
      }),
    onSaved: (patch) => void saved.push(patch)
  })
  return {
    settings,
    sent,
    saved,
    answer: async (error, passMs = 500) => {
      await turn()
      settle?.(error)
      await turn()
      mock.timers.tick(passMs)
      await turn()
    }
  }
}

describe('settings of the account', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }))
  afterEach(() => mock.timers.reset())

  it('show a change at once and say when the server has it', async () => {
    const { settings, sent, saved, answer } = slowServer()
    let drawn = 0
    const stop = settings.subscribe(() => drawn++)
    const done = settings.save({ defaultEventMinutes: 30 })
    assert.equal(settings.getView().value.defaultEventMinutes, 30)
    assert.deepEqual([settings.getView().saving, settings.getView().saved], [true, false])
    await answer()
    assert.equal(await done, true)
    assert.deepEqual([settings.getView().saving, settings.getView().saved], [false, true])
    assert.deepEqual(sent, [{ defaultEventMinutes: 30 }])
    assert.deepEqual(saved, [{ defaultEventMinutes: 30 }])
    assert.equal(drawn, 2)
    stop()
  })

  it('send changes one after another, so the last choice wins', async () => {
    const { settings, sent, answer } = slowServer()
    void settings.save({ timeZone: 'Asia/Tokyo' })
    await turn()
    const last = settings.save({ timeZone: 'Europe/Paris' })
    await answer()
    assert.equal(sent.length, 2)
    assert.equal(settings.getView().value.timeZone, 'Europe/Paris')
    assert.equal(settings.getView().saving, true)
    await answer()
    await last
    assert.equal(settings.getView().value.timeZone, 'Europe/Paris')
  })

  it('leave out what the user only passed on the way through a list', async () => {
    const { settings, sent, saved, answer } = slowServer()
    const first = settings.save({ timeZone: 'Asia/Tokyo' })
    await turn()
    const passed = ['Asia/Seoul', 'Asia/Dubai'].map((timeZone) => settings.save({ timeZone }))
    const both = settings.save({ timeZone: 'Asia/Dili', requireConfirmation: false })
    const last = settings.save({ timeZone: 'Europe/Paris' })
    assert.equal(settings.getView().value.timeZone, 'Europe/Paris')
    for (let i = 0; i < 3; i++) await answer()
    assert.deepEqual(await Promise.all([first, ...passed, both, last]), [
      true,
      false,
      false,
      true, // the only one that also turns the question off
      true
    ])
    const expected = [
      { timeZone: 'Asia/Tokyo' },
      { timeZone: 'Asia/Dili', requireConfirmation: false },
      { timeZone: 'Europe/Paris' }
    ]
    assert.deepEqual([sent, saved], [expected, expected])
    assert.deepEqual([settings.getView().saving, settings.getView().saved], [false, true])
  })

  it('do not send more than two changes a second', async () => {
    const { settings, sent, answer } = slowServer()
    void settings.save({ defaultEventMinutes: 30 })
    await turn()
    const next = settings.save({ requireConfirmation: false })
    await answer(undefined, 499)
    assert.equal(sent.length, 1)
    mock.timers.tick(1)
    await answer()
    assert.equal(await next, true)
    assert.equal(sent.length, 2)
  })

  it('put back a value that could not be saved, say why, and forget it on the next try', async () => {
    const { settings, saved, answer } = slowServer()
    const failed = settings.save({ requireConfirmation: false })
    await answer('RATE_LIMITED: slow down')
    assert.equal(await failed, false)
    const { value, errors, saved: isSaved } = settings.getView()
    assert.equal(value.requireConfirmation, true)
    assert.deepEqual(errors, { requireConfirmation: text().errors.RATE_LIMITED })
    assert.equal(isSaved, false)
    assert.deepEqual(saved, [])

    // Another setting keeps the message; the same one clears it.
    const other = settings.save({ defaultEventMinutes: 45 })
    await answer()
    await other
    assert.ok(settings.getView().errors.requireConfirmation)
    const again = settings.save({ requireConfirmation: false })
    assert.deepEqual(settings.getView().errors, {})
    await answer()
    await again
    assert.deepEqual(settings.getView().errors, {})
    assert.equal(settings.getView().value.requireConfirmation, false)
  })

  it('forget a reason once the app speaks another language', async () => {
    const { settings, answer } = slowServer()
    const failed = settings.save({ requireConfirmation: false })
    await answer('RATE_LIMITED: slow down')
    await failed
    const refused = settings.save({ language: 'en' })
    await answer('RATE_LIMITED: slow down')
    await refused
    assert.deepEqual(Object.keys(settings.getView().errors), ['requireConfirmation', 'language'])
    const changed = settings.save({ language: 'en' })
    await answer()
    await changed
    assert.deepEqual(settings.getView().errors, {})
  })

  it('do not complain about a choice the user has already replaced', async () => {
    const { settings, answer } = slowServer()
    void settings.save({ timeZone: 'Asia/Tokyo' })
    await turn()
    const last = settings.save({ timeZone: 'Europe/Paris' })
    await answer('TIMEOUT: slow')
    assert.deepEqual(settings.getView().errors, {})
    assert.equal(settings.getView().value.timeZone, 'Europe/Paris')
    await answer()
    assert.equal(await last, true)
  })

  it('are checked: they come from another process', () => {
    assert.deepEqual(checkedSettings(SETTINGS), SETTINGS)
    for (const bad of [
      null,
      {},
      { ...SETTINGS, timeZone: 7 },
      { ...SETTINGS, language: 'fr' },
      { ...SETTINGS, ttsVoiceId: undefined },
      { ...SETTINGS, requireConfirmation: 'yes' }
    ])
      assert.throws(() => checkedSettings(bad as UserSettings), JSON.stringify(bad))
    assert.equal(
      checkedSettings({ ...SETTINGS, defaultEventMinutes: undefined } as unknown as UserSettings)
        .defaultEventMinutes,
      60
    )
  })
})

describe('voices to choose from', () => {
  const voices = [
    { id: 'vi_VN-vais', name: 'VAIS', lang: 'vi_VN' },
    { id: 'en_US-amy', name: 'Amy', lang: 'en_US' },
    { id: 'gemini-Kore', name: 'Kore (nữ, rõ ràng)', lang: 'vi-VN' }
  ]
  const ids = (lang: 'vi' | 'en' | 'zh'): string[] => voicesFor(voices, lang).map(({ id }) => id)

  it('are those that speak the language; Gemini speaks every one', () => {
    assert.deepEqual(ids('vi'), ['vi_VN-vais', 'gemini-Kore'])
    assert.deepEqual(ids('en'), ['en_US-amy', 'gemini-Kore'])
    assert.deepEqual(ids('zh'), ['gemini-Kore'])
  })

  it('are named without the Vietnamese description in other languages', () => {
    assert.equal(voiceName(voices[2], 'vi'), 'Kore (nữ, rõ ràng)')
    assert.equal(voiceName(voices[2], 'en'), 'Kore')
    assert.equal(voiceName({ id: 'x', name: '', lang: 'vi' }, 'vi'), 'x')
  })

  it('give way to the default one when they do not speak the new language', () => {
    const toDefault = { language: 'en', ttsVoiceId: null }
    assert.deepEqual(languagePatch('en', 'vi_VN-vais', voices), toDefault)
    assert.deepEqual(languagePatch('en', 'gemini-Kore', voices), { language: 'en' })
    assert.deepEqual(languagePatch('en', null, voices), { language: 'en' })
    // The list could not be read: the server finds a voice for the language by itself.
    assert.deepEqual(languagePatch('en', 'vi_VN-vais', null), { language: 'en' })
  })
})

describe('what reads the answers aloud', () => {
  const piper = [
    { id: 'vi_VN-vais', name: 'VAIS', lang: 'vi_VN', isDefault: true },
    { id: 'en_US-amy', name: 'Amy', lang: 'en_US' }
  ]
  // The server's own default comes first among Gemini's voices; Piper's default stays the one of the list.
  const voices = [
    ...piper,
    { id: 'gemini-kore', name: 'Kore (nữ, rõ ràng)', lang: 'vi-VN' },
    { id: 'gemini-puck', name: 'Puck (nam, vui vẻ)', lang: 'vi-VN' }
  ]

  it('is Gemini exactly when one of its voices is saved; no saved voice is Piper', () => {
    assert.equal(engineOf(null), 'piper')
    assert.equal(engineOf('vi_VN-vais'), 'piper')
    assert.equal(engineOf('gemini-puck'), 'gemini')
  })

  it('offers its own voices only: those of Piper that speak the language, all of Gemini', () => {
    const ids = (engine: 'piper' | 'gemini', lang: 'vi' | 'en' | 'zh'): string[] =>
      voicesOfEngine(voices, engine, lang).map(({ id }) => id)
    assert.deepEqual(ids('piper', 'vi'), ['vi_VN-vais'])
    assert.deepEqual(ids('piper', 'en'), ['en_US-amy'])
    assert.deepEqual(ids('piper', 'zh'), [])
    assert.deepEqual(ids('gemini', 'zh'), ['gemini-kore', 'gemini-puck'])
    assert.deepEqual(voicesOfEngine(piper, 'gemini', 'vi'), [])
  })

  it("is changed by saving Piper's default voice, or the first of Gemini's: the server's default", () => {
    assert.deepEqual(enginePatch('piper', voices), { ttsVoiceId: null })
    assert.deepEqual(enginePatch('piper', []), { ttsVoiceId: null })
    assert.deepEqual(enginePatch('gemini', voices), { ttsVoiceId: 'gemini-kore' })
    // Nothing of Gemini's to save.
    assert.equal(enginePatch('gemini', piper), null)
  })

  it('can be Gemini only with a key, on a server that offers its voices', () => {
    assert.equal(geminiState(true, voices), 'ready')
    assert.equal(geminiState(false, piper), 'no-key')
    // The key is gone, the list is not read again yet.
    assert.equal(geminiState(false, voices), 'no-key')
    assert.equal(geminiState(true, piper), 'off')
    // The server offers Gemini's voices to those with a key only: while the key is not known, the list tells.
    assert.equal(geminiState(null, voices), 'ready')
    assert.equal(geminiState(null, piper), null)
    assert.equal(geminiState(true, null), null)
    // No key: Gemini cannot be chosen, even before the list is read or when it failed to load.
    assert.equal(geminiState(false, null), 'no-key')
  })
})

describe('durations in words', () => {
  it('are written in the units of each language', () => {
    const shown = (['vi', 'en', 'zh'] as const).map((lang) => {
      setLang(lang)
      return [15, 60, 300, 3600, 5400, 7200].map((seconds) => text().duration(seconds))
    })
    assert.deepEqual(shown, [
      ['15 giây', '1 phút', '5 phút', '1 giờ', '1 giờ 30 phút', '2 giờ'],
      ['15 seconds', '1 minute', '5 minutes', '1 hour', '1 hour 30 minutes', '2 hours'],
      ['15 秒', '1 分钟', '5 分钟', '1 小时', '1 小时 30 分钟', '2 小时']
    ])
  })
})
