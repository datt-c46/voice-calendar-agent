import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { LlmKeysStatus } from '../src/shared/backend'
import type { LocalLlmStatusDTO } from '../src/shared/ipc'
import {
  answeringModel,
  canChat,
  isSameModel,
  usesLocal
} from '../src/renderer/src/utils/answeringModel'

const GEMINI: LlmKeysStatus = {
  enabled: true,
  active: 'gemini',
  keys: [
    {
      provider: 'gemini',
      configured: true,
      keyHint: '1234',
      model: 'gemini-x',
      models: ['gemini-x']
    }
  ]
}
const NO_KEY: LlmKeysStatus = { ...GEMINI, active: null }
const local = (
  state: LocalLlmStatusDTO['state'],
  memory?: LocalLlmStatusDTO['memory']
): LocalLlmStatusDTO => ({
  id: 'qwen3.5:4b',
  state,
  model: 'Qwen',
  bytes: 1,
  ...(memory ? { memory } : {})
})

const CLOUD = { kind: 'cloud', name: 'gemini-x', provider: 'gemini' } as const
const READY = { kind: 'local', name: 'Qwen', state: 'ready' } as const

describe('the model that answers', () => {
  it('is the online one of the key in use, unless the one on this computer is chosen', () => {
    assert.deepEqual(answeringModel(false, local('installed', 'loaded'), GEMINI), CLOUD)
    assert.deepEqual(answeringModel(false, null, GEMINI), CLOUD)
    assert.deepEqual(answeringModel(true, local('installed', 'loaded'), GEMINI), READY)
    assert.deepEqual(answeringModel(true, local('installed', 'loaded'), null), READY)
  })

  it('is none without a key, or on a server that uses none', () => {
    assert.deepEqual(answeringModel(false, null, NO_KEY), { kind: 'none' })
    assert.deepEqual(answeringModel(false, null, { ...GEMINI, enabled: false }), { kind: 'none' })
  })

  it('is not guessed before it is known', () => {
    assert.equal(answeringModel(false, null, null), null)
    assert.equal(answeringModel(true, null, GEMINI), null)
  })

  it('stays the online one until the other one has been downloaded', () => {
    for (const state of ['not-installed', 'downloading'] as const) {
      assert.deepEqual(answeringModel(true, local(state), GEMINI), CLOUD)
      assert.equal(usesLocal(true, local(state)), false)
    }
  })

  it('on this computer says whether it can answer now', () => {
    const state = (status: LocalLlmStatusDTO): string | undefined => {
      const model = answeringModel(true, status, GEMINI)
      return model?.kind === 'local' ? model.state : undefined
    }
    assert.equal(state(local('installed', 'loading')), 'loading')
    // Not in memory: it answers all the same, only later.
    assert.equal(state(local('installed', 'empty')), 'ready')
    // Ollama was closed: the online one does not take over by itself.
    assert.equal(state(local('no-runtime')), 'no-runtime')
  })

  it('changes when the kind or the name does, not when it has been loaded', () => {
    assert.equal(isSameModel(READY, { ...READY, state: 'loading' }), true)
    assert.equal(isSameModel(CLOUD, { ...CLOUD, name: 'gemini-y' }), false)
    assert.equal(isSameModel(CLOUD, READY), false)
    assert.equal(isSameModel(CLOUD, { kind: 'none' }), false)
    assert.equal(isSameModel({ kind: 'none' }, { kind: 'none' }), true)
  })

  it('can be asked anything when there is one', () => {
    assert.equal(canChat(CLOUD), true)
    assert.equal(canChat(READY), true)
    assert.equal(canChat({ ...READY, state: 'loading' }), true)
    assert.equal(canChat({ ...READY, state: 'no-runtime' }), false)
    assert.equal(canChat({ kind: 'none' }), false)
    assert.equal(canChat(null), false)
  })
})
