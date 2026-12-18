import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { LlmKeysStatus } from '../src/shared/backend'
import type { LocalLlmStatusDTO } from '../src/shared/ipc'
import { LOCAL_MODELS } from '../src/shared/localModels'
import { showsModelGuide } from '../src/renderer/src/utils/modelGuide'

const key = (configured: boolean): LlmKeysStatus['keys'][number] => ({
  provider: 'gemini',
  configured,
  keyHint: configured ? '1234' : null,
  model: 'gemini-x',
  models: ['gemini-x']
})
const NO_KEY: LlmKeysStatus = { enabled: true, active: null, keys: [key(false)] }
const GEMINI: LlmKeysStatus = { enabled: true, active: 'gemini', keys: [key(true)] }

/** Every model on this computer in the same state, but the first one in `first`. */
const models = (
  state: LocalLlmStatusDTO['state'],
  first: LocalLlmStatusDTO['state'] = state
): LocalLlmStatusDTO[] =>
  LOCAL_MODELS.map(({ id, name, bytes }, i) => ({
    id,
    model: name,
    bytes,
    state: i === 0 ? first : state
  }))
const NOTHING = { models: models('not-installed'), inUse: false }

describe('the guide to a model', () => {
  it('shows by itself to whoever has no model at all', () => {
    assert.equal(showsModelGuide(false, NO_KEY, NOTHING), true)
    assert.equal(showsModelGuide(false, { ...NO_KEY, keys: [] }, NOTHING), true)
    // Without Ollama, and while a model is still being downloaded, there is none yet either.
    assert.equal(
      showsModelGuide(false, NO_KEY, { models: models('no-runtime'), inUse: false }),
      true
    )
    const downloading = models('not-installed', 'downloading')
    assert.equal(showsModelGuide(false, NO_KEY, { models: downloading, inUse: false }), true)
  })

  it('goes away with a saved online key, whether it is the one in use or not', () => {
    assert.equal(showsModelGuide(false, GEMINI, NOTHING), false)
    assert.equal(showsModelGuide(false, { ...GEMINI, active: null }, NOTHING), false)
  })

  it('goes away with a model on this computer, in use or only downloaded', () => {
    const installed = models('not-installed', 'installed')
    assert.equal(showsModelGuide(false, NO_KEY, { models: installed, inUse: false }), false)
    assert.equal(showsModelGuide(false, NO_KEY, { models: installed, inUse: true }), false)
    // Chosen, with Ollama closed: the model is there all the same.
    assert.equal(
      showsModelGuide(false, NO_KEY, { models: models('no-runtime'), inUse: true }),
      false
    )
  })

  it('does not come up before the keys and the models on this computer are known', () => {
    assert.equal(showsModelGuide(false, null, NOTHING), false)
    assert.equal(showsModelGuide(false, NO_KEY, { models: null, inUse: false }), false)
    assert.equal(showsModelGuide(false, null, { models: null, inUse: false }), false)
  })

  it('does not show by itself for a server that asks no model anything', () => {
    assert.equal(showsModelGuide(false, { ...NO_KEY, enabled: false }, NOTHING), false)
  })

  it('shows whenever it was asked for, with a model or before anything is known', () => {
    assert.equal(showsModelGuide(true, GEMINI, NOTHING), true)
    assert.equal(showsModelGuide(true, null, { models: null, inUse: false }), true)
    assert.equal(showsModelGuide(true, { ...GEMINI, enabled: false }, NOTHING), true)
  })
})
