import type { UserSettings } from '../../../shared/backend'
import { parseIpcError } from '../../../shared/errors'
import { isLang } from '../../../shared/i18n'

export type SettingKey = keyof UserSettings

const USUAL_EVENT_MINUTES = 60
/** At most two requests a second: the server limits how many it takes. */
const REQUEST_GAP_MS = 500

/** Settings come from another process: never trust their shape. A server without event lengths uses the usual one. */
export function checkedSettings(settings: UserSettings): UserSettings {
  if (
    !settings ||
    typeof settings.timeZone !== 'string' ||
    !(settings.language === 'auto' || isLang(settings.language)) ||
    !(settings.ttsVoiceId === null || typeof settings.ttsVoiceId === 'string') ||
    typeof settings.requireConfirmation !== 'boolean'
  ) {
    throw new Error('Invalid settings')
  }
  const { defaultEventMinutes } = settings
  return {
    ...settings,
    defaultEventMinutes: Number.isInteger(defaultEventMinutes)
      ? defaultEventMinutes
      : USUAL_EVENT_MINUTES
  }
}

export interface AccountSettingsView {
  /** What the server has, plus the changes on their way to it. */
  value: UserSettings
  saving: boolean
  /** The last change reached the server. */
  saved: boolean
  /** Why the last change of a setting could not be saved; its control is back at the saved value. */
  errors: Partial<Record<SettingKey, string>>
}

export interface AccountSettingsDeps {
  send: (patch: Partial<UserSettings>) => Promise<UserSettings>
  /** Runs for every saved change, even after the dialog was closed. */
  onSaved: (patch: Partial<UserSettings>) => void
}

/**
 * Saves every change at once. Changes are sent one after another, so the last choice wins even when an earlier answer
 * is slow; one that fails is dropped, and the control shows the saved value again. The arrow keys can run through a
 * whole list: what the user has moved on from by the time it would be sent is left out.
 */
export class AccountSettings {
  private saved: UserSettings
  private pending: Partial<UserSettings>[] = []
  private tail: Promise<unknown> = Promise.resolve()
  private gap: Promise<unknown> = Promise.resolve()
  private view: AccountSettingsView
  private readonly listeners = new Set<() => void>()

  constructor(
    initial: UserSettings,
    private readonly deps: AccountSettingsDeps
  ) {
    this.saved = initial
    this.view = { value: initial, saving: false, saved: false, errors: {} }
  }

  // Arrow functions: handed to React as they are.
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  readonly getView = (): AccountSettingsView => this.view

  /** True once the server has the change; false when it failed or was left out. */
  readonly save = (patch: Partial<UserSettings>): Promise<boolean> => {
    this.pending.push(patch)
    this.publish(false, this.errorsWithout(patch))
    const turn = this.tail.then(() => this.send(patch))
    this.tail = turn
    return turn
  }

  private async send(patch: Partial<UserSettings>): Promise<boolean> {
    if (!this.isReplaced(patch)) await this.gap
    if (this.isReplaced(patch)) {
      this.pending.splice(this.pending.indexOf(patch), 1)
      return false
    }
    this.gap = new Promise((done) => setTimeout(done, REQUEST_GAP_MS))
    let problem: string | null = null
    try {
      this.saved = checkedSettings(await this.deps.send(patch))
    } catch (err) {
      problem = parseIpcError(err).message
    }
    this.pending.splice(this.pending.indexOf(patch), 1)
    // Reasons given in another language are of no use any more.
    const errors = patch.language && problem === null ? {} : this.errorsWithout(patch)
    if (problem !== null) {
      for (const key of Object.keys(patch) as SettingKey[]) {
        const changedAgain = this.pending.some((later) => key in later)
        if (!changedAgain) errors[key] = problem
      }
    }
    this.publish(problem === null, errors)
    if (problem === null) this.deps.onSaved(patch)
    return problem === null
  }

  private isReplaced(patch: Partial<UserSettings>): boolean {
    const later = this.pending.slice(this.pending.indexOf(patch) + 1)
    return Object.keys(patch).every((key) => later.some((other) => key in other))
  }

  private errorsWithout(patch: Partial<UserSettings>): AccountSettingsView['errors'] {
    const errors = { ...this.view.errors }
    for (const key of Object.keys(patch) as SettingKey[]) delete errors[key]
    return errors
  }

  private publish(saved: boolean, errors: AccountSettingsView['errors']): void {
    this.view = {
      value: Object.assign({}, this.saved, ...this.pending),
      saving: this.pending.length > 0,
      saved,
      errors
    }
    this.listeners.forEach((listener) => listener())
  }
}
