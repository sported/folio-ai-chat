import { maxPictures, referenceURL } from './images'
import type { ImageBrief } from './imageContext'
import type { Message } from './storage'
import { personalize, type Memory } from './memory'
import type { Model } from './providers'

export async function context(messages: Message[], model: Model, brief?: ImageBrief, memory?: Memory) {
  if (model.mode === 'image') {
    if (!brief || brief.missing)
      throw new Error('Describe what you want to create or attach a reference image.')
    return [
      {
        role: 'user' as const,
        content: brief.prompt,
        ...(brief.pictures.length
          ? { images: await Promise.all(brief.pictures.map(referenceURL)) }
          : {}),
      },
    ]
  }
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
    const text = message.file
      ? message.content + '\n\nAttached file ' + message.file.name + ':\n' + message.file.content
      : message.content
    const content = i === messages.length - 1 ? personalize(text, memory) : text
    length += content.length
    if (length > 245000 || result.length === 99) break
    // Never replay a previous provider's pictures to a different provider.
    const pictures = brief
      ? i === messages.length - 1
        ? brief.pictures
        : undefined
      : message.model.provider === model.provider
        ? message.pictures
        : undefined
    if (pictures?.length && pictures.length > remaining) break
    const item: { role: Message['role']; content: string; images?: string[] } = {
      role: message.role,
      content,
    }
    if (pictures?.length) {
      item.images = await Promise.all(pictures.map(referenceURL))
      remaining -= pictures.length
    }
    result.unshift(item)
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
  brief?: ImageBrief,
  memory?: Memory,
) {
  const response = await fetch('/api/generate', {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    signal,
    headers: { 'Content-Type': 'application/json', ...(key ? { 'x-provider-key': key } : {}) },
    body: JSON.stringify({
      provider: model.provider,
      keySource: key ? 'browser' : 'server',
      model: model.id,
      mode: model.mode,
      messages: await context(messages, model, brief, memory),
      allowImageTool,
    }),
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    if (typeof data?.error === 'string') throw new Error(data.error)
    if (response.status === 413)
      throw new Error('This request is too large. Try fewer images or a shorter prompt.')
    if ([408, 504].includes(response.status))
      throw new Error('The request timed out. Check provider usage before retrying.')
    throw new Error('The request failed (HTTP ' + response.status + '). Please try again later.')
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
