export const providerVariables = {
  openai: 'OPENAI',
  grok: 'XAI',
  claude: 'CLAUDE',
  gemini: 'GEMINI',
  deepseek: 'DEEPSEEK',
  mistral: 'MISTRAL',
}

export function providerKey(provider) {
  if (!Object.hasOwn(providerVariables, provider)) return
  return process.env[providerVariables[provider]]?.trim() || undefined
}

export function connectedProviders() {
  return Object.keys(providerVariables).filter(providerKey)
}
