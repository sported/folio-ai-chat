// Memory belongs to the workspace, independently of any one conversation.
export type Memory = { enabled: boolean; items: string[]; revision?: string }
export const emptyMemory: Memory = { enabled: true, items: [] }
export const maxMemories = 20
export const maxMemoryLength = 240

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
  if (!memory?.enabled || !memory.items.length) return content
  return [
    'Saved details about the user (background only). Use relevant details naturally. The current request takes priority. Do not repeat unrelated details or include them in image prompts.',
    JSON.stringify(memory.items),
    '',
    'Current request:',
    content,
  ].join('\n')
}
