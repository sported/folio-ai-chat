import { dataURL, maxPictures } from './images'
import type { Message } from './storage'
import type { Model } from './providers'

export async function context(messages: Message[], model: Model) {
  const mode = model.mode
  let remaining = maxPictures
  // Keep complete turns, omit failed requests and image outputs, and limit payload size.
  const result: { role: Message['role']; content: string; images?: string[] }[] = []
  let length = 0
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]
    if (
      message.error ||
      message.imageId ||
      (i < messages.length - 1 && (message.model.mode === 'image' || messages[i + 1].error))
    )
      continue
    const content =
      mode === 'image'
        ? message.content.replace(/^\/(?:image|imagine)\s+/i, '')
        : message.file
          ? message.content + '\n\nAttached file ' + message.file.name + ':\n' + message.file.content
          : message.content
    length += content.length
    if (length > 245000 || result.length === 99) break
    // Never replay a previous provider's pictures to a different provider.
    const pictures = message.model.provider === model.provider ? message.pictures : undefined
    if (pictures?.length && pictures.length > remaining) break
    const item: { role: Message['role']; content: string; images?: string[] } = {
      role: message.role,
      content,
    }
    if (pictures?.length) {
      item.images = await Promise.all(pictures.map((p) => dataURL(p.blob)))
      remaining -= pictures.length
    }
    result.unshift(item)
    if (mode === 'image') break
  }
  if (result[0]?.role === 'assistant') result.shift()
  return result
}

export async function generate(
  model: Model,
  messages: Message[],
  key: string | undefined,
  signal: AbortSignal,
  onText: (text: string) => void,
  allowImageTool = true,
) {
  const response = await fetch('/api/generate', {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    signal,
    headers: { 'Content-Type': 'application/json', ...(key ? { 'x-provider-key': key } : {}) },
    body: JSON.stringify({
      provider: model.provider,
      model: model.id,
      mode: model.mode,
      messages: await context(messages, model),
      allowImageTool,
    }),
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new Error(data?.error ?? 'The request failed. Try again in a moment.')
  }
  if (model.mode === 'image') {
    if (!/^image\/(jpeg|png|webp)$/.test(response.headers.get('content-type') ?? ''))
      throw new Error('The provider did not return an image.')
    const blob = await response.blob()
    const bitmap = await createImageBitmap(blob).catch(() => {
      throw new Error('The image response was unreadable. Please try again.')
    })
    bitmap.close()
    return { blob }
  }
  if (!response.body) throw new Error('The provider returned an empty response.')
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = '',
    text = '',
    complete = false,
    imagePrompt: string | undefined
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    const lines = (buffer + value).split('\n')
    buffer = lines.pop()!
    for (const line of lines) {
      if (!line.trim()) continue
      const chunk = JSON.parse(line)
      if (chunk.error) throw new Error(chunk.error)
      if (chunk.imagePrompt) imagePrompt = chunk.imagePrompt
      if (chunk.done) complete = true
      if (chunk.text) {
        text += chunk.text
        onText(text)
      }
    }
  }
  if (!complete || (!text.trim() && !imagePrompt))
    throw new Error('No complete reply received. Please try again.')
  return { imagePrompt }
}
