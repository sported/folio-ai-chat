import openai from '@lobehub/icons-static-svg/icons/openai.svg'
import claude from '@lobehub/icons-static-svg/icons/claude-color.svg'
import gemini from '@lobehub/icons-static-svg/icons/gemini-color.svg'
import grok from '@lobehub/icons-static-svg/icons/grok.svg'
import mistral from '@lobehub/icons-static-svg/icons/mistral-color.svg'
import deepseek from '@lobehub/icons-static-svg/icons/deepseek-color.svg'

export const providers = {
  openai: {
    name: 'OpenAI',
    logo: openai,
    url: 'https://platform.openai.com/api-keys',
    chat: { 'gpt-5.4-mini': 'GPT-5.4 mini', 'gpt-5.4': 'GPT-5.4', 'gpt-6-luna': 'GPT-6 Luna' },
    image: { 'gpt-image-2.6-flare': 'GPT Image 2.6 Flare', 'gpt-image-2': 'GPT Image 2' },
  },
  claude: {
    name: 'Anthropic · Claude',
    logo: claude,
    url: 'https://platform.claude.com/settings/keys',
    chat: {
      'claude-sonnet-4-6': 'Claude Sonnet 4.6',
      'claude-sonnet-5-6': 'Claude Sonnet 5.6',
      'claude-haiku-4-5': 'Claude Haiku 4.5',
    },
    image: {},
  },
  grok: {
    name: 'xAI · Grok',
    logo: grok,
    url: 'https://console.x.ai/team/default/api-keys',
    chat: { 'grok-4.3': 'Grok 4.3', 'grok-4.7': 'Grok 4.7' },
    image: { 'grok-imagine-image': 'Grok Imagine', 'grok-imagine-image-2.0': 'Grok Imagine 2.0' },
  },
  gemini: {
    name: 'Google Gemini',
    logo: gemini,
    url: 'https://aistudio.google.com/apikey',
    chat: { 'gemini-3.5-flash': 'Gemini 3.5 Flash', 'gemini-3.8-flash': 'Gemini 3.8 Flash' },
    image: {
      'gemini-3.1-flash-image': 'Gemini 3.1 Flash Image',
      'gemini-nano-banana-3': 'Nano Banana 3',
    },
  },
  deepseek: {
    name: 'DeepSeek',
    logo: deepseek,
    url: 'https://platform.deepseek.com/api_keys',
    chat: { 'deepseek-v4-flash': 'DeepSeek V4 Flash', 'deepseek-v4-pro': 'DeepSeek V4 Pro' },
    image: {},
  },
  mistral: {
    name: 'Mistral',
    logo: mistral,
    url: 'https://console.mistral.ai/api-keys',
    chat: { 'mistral-large-latest': 'Mistral Large', 'mistral-small-latest': 'Mistral Small' },
    image: {},
  },
}
export type Provider = keyof typeof providers
export type Mode = 'chat' | 'image'
export type Model = { provider: Provider; id: string; mode: Mode }
export const providerIds = Object.keys(providers) as Provider[]
export const supports = (id: Provider, mode: Mode) => Object.keys(providers[id][mode]).length > 0
export function firstModel(mode: Mode, provider: Provider = 'openai'): Model {
  return { provider, id: Object.keys(providers[provider][mode])[0], mode }
}
export function label({ provider, id, mode }: Model) {
  const names: Record<string, string> = providers[provider][mode]
  return Object.hasOwn(names, id) ? names[id] : id
}
