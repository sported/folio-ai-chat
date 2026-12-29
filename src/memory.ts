// Memory belongs to the workspace, independently of any one conversation.
export type Memory = { enabled: boolean; text: string; revision?: string }
export type StoredMemory = Memory | { enabled: boolean; items: string[]; revision?: string }
export const emptyMemory: Memory = { enabled: true, text: '' }
export const maxMemoryLength = 5000

// Read legacy lists without writing to storage. Even a full old list fits
// with a blank line between entries (20 × 240 + 38 = 4,838 characters).
export function readMemory(value?: StoredMemory): Memory {
  if (!value) return emptyMemory
  if ('text' in value) return value
  return { enabled: value.enabled, text: value.items.join('\n\n'), revision: value.revision }
}

// Explicit commands open a review form. Never infer memories from a reply.
export function memoryCommand(text: string) {
  const request = text.trim()
  if (/^\/remember(?:\s|$)/i.test(request)) return request.slice('/remember'.length).trim()
  const match = request.match(/^(?:please\s+)?remember\s+(?:that\s+)?((?:i\b|my\b|we\b|our\b)[\s\S]*)$/i)
  if (match) return match[1]
  return request.match(/^(?:please\s+)?remember\s+that\s+([\s\S]+)$/i)?.[1]
}

// This stays in the user's role, separate from provider instructions. Only the
// outgoing copy gets the context, so it never becomes a permanent chat turn.
export function personalize(content: string, memory?: Memory) {
  if (!memory?.enabled || !memory.text) return content
  return [
    'Saved details about the user (background only). Use relevant details naturally. The current request takes priority. Do not repeat unrelated details or include them in image prompts.',
    memory.text,
    '',
    'Current request:',
    content,
  ].join('\n')
}
