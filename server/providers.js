export const providerVariables = {
  openai: ['OPENAI', 'OPENAI_API_KEY', 'OPENAI_KEY', 'OPEN_AI', 'OPENAO'],
  grok: ['XAI', 'XAI_API_KEY'],
  claude: ['CLAUDE', 'ANTHROPIC_API_KEY'],
  gemini: ['GEMINI', 'GEMINI_API_KEY'],
  deepseek: ['DEEPSEEK', 'DEEPSEEK_API_KEY'],
  mistral: ['MISTRAL', 'MISTRAL_API_KEY'],
}

export function providerKey(provider) {
  if (!Object.hasOwn(providerVariables, provider)) return
  for (const variable of providerVariables[provider]) {
    const raw = process.env[variable]?.trim()
    if (!raw) continue
    // Some deployment dashboards preserve literal quotes or a copied header prefix.
    const value = raw
      .replace(/^(['"])(.*)\1$/, '$2')
      .trim()
      .replace(/^Bearer\s+/i, '')
      .trim()
    if (value) return value
  }
}

export function connectedProviders() {
  return Object.keys(providerVariables).filter(providerKey)
}
