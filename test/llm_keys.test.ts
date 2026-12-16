import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { LlmKeysStatus, LlmKeyStatus } from '../src/shared/backend'
import { LLM_PROVIDERS, providerOfKey, PROVIDERS } from '../src/shared/llmProviders'
import { checkedLlmKeys, keyOf, usesLlm, withChange } from '../src/renderer/src/utils/llmKeys'

const key = (provider: LlmKeyStatus['provider'], keyHint: string | null = null): LlmKeyStatus => ({
  provider,
  configured: keyHint !== null,
  keyHint,
  model: `${provider}-a`,
  models: [`${provider}-a`, `${provider}-b`]
})
const STATUS: LlmKeysStatus = {
  enabled: true,
  active: 'gemini',
  keys: [key('gemini', '1234'), key('openai', '5678'), key('anthropic')]
}

describe('the provider of an API key', () => {
  it('is known from how the key begins', () => {
    const keys: Array<[string, string | null]> = [
      [`AIza${'x'.repeat(35)}`, 'gemini'],
      [`AQ.${'x'.repeat(50)}`, 'gemini'],
      [`sk-proj-${'x'.repeat(120)}`, 'openai'],
      [`sk-svcacct-${'x'.repeat(120)}`, 'openai'],
      [`sk-ant-api03-${'x'.repeat(95)}`, 'anthropic'],
      [`sk-or-v1-${'0a'.repeat(32)}`, 'openrouter'],
      [`sk-${'0a'.repeat(16)}`, 'deepseek'],
      [`  sk-ant-api03-${'x'.repeat(95)}\n`, 'anthropic']
    ]
    for (const [pasted, provider] of keys) assert.equal(providerOfKey(pasted), provider, pasted)
  })

  it('stays open for a key several providers could have written, and while it is being typed', () => {
    for (const typed of [
      '',
      'sk-',
      'sk-a',
      `sk-${'xY3'.repeat(16)}`,
      `sk-${'0a'.repeat(10)}`,
      'AI'
    ])
      assert.equal(providerOfKey(typed), null, typed)
  })

  it('has a page where the user makes a key', () => {
    for (const provider of LLM_PROVIDERS)
      assert.equal(new URL(PROVIDERS[provider].keyPage).protocol, 'https:')
  })
})

describe('the state of the keys', () => {
  it('is checked: it comes from another process', () => {
    assert.deepEqual(checkedLlmKeys(STATUS), STATUS)
    for (const bad of [null, undefined, {}, { enabled: true }, { enabled: 'yes', keys: [] }])
      assert.throws(() => checkedLlmKeys(bad as unknown as LlmKeysStatus), /Invalid state/)
  })

  it('leaves out what this version of the app does not know', () => {
    const newer = {
      ...STATUS,
      active: 'mistral',
      keys: [
        ...STATUS.keys,
        { ...key('gemini'), provider: 'mistral' },
        null,
        { provider: 'openai' }
      ]
    }
    assert.deepEqual(checkedLlmKeys(newer as unknown as LlmKeysStatus), { ...STATUS, active: null })
  })

  it('tells whether an online model answers', () => {
    assert.equal(usesLlm(STATUS), true)
    assert.equal(usesLlm({ ...STATUS, active: null }), false)
    // A server that reads commands by rules only: the keys are of no use for that.
    assert.equal(usesLlm({ ...STATUS, enabled: false }), false)
  })

  it('shows a change before the server has answered', () => {
    const other = withChange(STATUS, 'openai', { active: true })
    assert.equal(other.active, 'openai')
    assert.deepEqual(other.keys, STATUS.keys)
    const model = withChange(STATUS, 'openai', { model: 'openai-b' })
    assert.equal(model.active, 'gemini')
    assert.equal(keyOf(model, 'openai')?.model, 'openai-b')
    assert.deepEqual(keyOf(model, 'gemini'), keyOf(STATUS, 'gemini'))
    assert.equal(keyOf(STATUS, 'deepseek'), undefined)
  })
})
