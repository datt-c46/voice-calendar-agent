/** The online services whose API key the user can save, with the ids and in the order of voice-backend. */
export const LLM_PROVIDERS = ['gemini', 'openai', 'anthropic', 'openrouter', 'deepseek'] as const
export type LlmProvider = (typeof LLM_PROVIDERS)[number]

export const isLlmProvider = (value: unknown): value is LlmProvider =>
  LLM_PROVIDERS.some((known) => known === value)

interface ProviderInfo {
  /** In a sentence; the same in every language. */
  name: string
  /** In a list, with the product people know it by. */
  label: string
  /** Where the user makes a key. */
  keyPage: string
}

export const PROVIDERS: Readonly<Record<LlmProvider, ProviderInfo>> = {
  gemini: {
    name: 'Gemini',
    label: 'Google Gemini',
    keyPage: 'https://aistudio.google.com/apikey'
  },
  openai: {
    name: 'OpenAI',
    label: 'OpenAI (ChatGPT)',
    keyPage: 'https://platform.openai.com/api-keys'
  },
  anthropic: {
    name: 'Anthropic',
    label: 'Anthropic (Claude)',
    keyPage: 'https://platform.claude.com/settings/keys'
  },
  openrouter: {
    name: 'OpenRouter',
    label: 'OpenRouter',
    keyPage: 'https://openrouter.ai/settings/keys'
  },
  deepseek: {
    name: 'DeepSeek',
    label: 'DeepSeek',
    keyPage: 'https://platform.deepseek.com/api_keys'
  }
}

/** How the keys of a provider begin. A plain "sk-…" is left out: old OpenAI keys and others' look like that. */
const KEY_STARTS: ReadonlyArray<readonly [RegExp, LlmProvider]> = [
  [/^sk-ant-/, 'anthropic'],
  [/^sk-or-/, 'openrouter'],
  [/^sk-(?:proj|svcacct)-/, 'openai'],
  [/^sk-[0-9a-f]{32}$/, 'deepseek'],
  [/^(?:AIza|AQ\.)/, 'gemini']
]

/** Whose key this is, when its look tells. */
export function providerOfKey(key: string): LlmProvider | null {
  return KEY_STARTS.find(([start]) => start.test(key.trim()))?.[1] ?? null
}
