import { dataURL, type RemoteMedia } from './images'
import type { Chat, Artwork } from './storage'
import type { Memory, StoredMemory } from './memory'
import type { Provider } from './providers'

type Snapshot = {
  cloud: boolean
  memory?: StoredMemory
  chats: (Chat & { revision: string })[]
  images: Artwork[]
  providers: Provider[]
}
const revisions = new Map<string, string>()
const saved = new WeakMap<Blob, RemoteMedia>()

export class StorageError extends Error {}

async function request<T>(body?: Blob, part = false): Promise<T> {
  const response = await fetch('/api/workspace' + (part ? '?part=1' : ''), {
    method: body ? 'POST' : 'GET',
    body,
    redirect: 'error',
    credentials: 'same-origin',
    cache: 'no-store',
  })
  if (!response.ok) {
    const detail = await response.json().catch(() => null)
    throw new StorageError(detail?.error ?? 'Cloud storage is unavailable. Try again.')
  }
  return response.json()
}

export async function readWorkspace() {
  const state = await request<Snapshot>()
  if (state.cloud) {
    revisions.clear()
    for (const chat of state.chats) revisions.set(chat.id, chat.revision)
  }
  return state
}

const partSize = 3_500_000
const json = (value: unknown) => new Blob([JSON.stringify(value)], { type: 'application/json' })

async function write(action: Record<string, unknown>) {
  // Already saved files travel as references. Only new pictures are included in a save.
  const fresh = new Map<Blob, RemoteMedia>()
  const metadata = JSON.stringify(action, (_field, value) => {
    if (!(value instanceof Blob)) return value
    const ref = saved.get(value) ?? fresh.get(value)
    if (ref) return ref
    const media = { id: crypto.randomUUID(), type: value.type }
    fresh.set(value, media)
    return media
  })
  const uploads = []
  for (const [blob, ref] of fresh)
    uploads.push({ id: ref.id, data: (await dataURL(blob)).split(',')[1] })
  let body = json({ ...JSON.parse(metadata), uploads })
  if (body.size > partSize) {
    if (body.size > partSize * 24) throw new StorageError('This chat is too large. Start a new chat.')
    const parts = []
    for (let i = 0; i < body.size; i += partSize) {
      const chunk = body.slice(i, i + partSize, 'application/octet-stream')
      const { id } = await request<{ id: string }>(chunk, true)
      parts.push(id)
    }
    body = json({ parts })
  }
  const result = await request<{ revision: string; memory?: StoredMemory }>(body)
  for (const [blob, ref] of fresh) saved.set(blob, ref)
  return result
}

export async function saveChat(chat: Chat, image?: Artwork, includeMemory = false) {
  const { revision, memory } = await write({
    action: 'save',
    chat,
    image,
    revision: revisions.get(chat.id),
    includeMemory,
  })
  revisions.set(chat.id, revision)
  return memory
}

export async function saveMemory(memory: Memory): Promise<Memory> {
  const { revision } = await write({ action: 'saveMemory', ...memory })
  return { ...memory, revision }
}
export async function removeChat(id: string) {
  await write({ action: 'deleteChat', id, revision: revisions.get(id) })
  revisions.delete(id)
}
export async function removeImage(id: string) {
  await write({ action: 'deleteImage', id })
}

export async function importLocal(chats: Chat[], images: Artwork[]) {
  const state = await request<Snapshot>()
  const existingChats = new Set(state.chats.map((c) => c.id))
  const existingImages = new Set(state.images.map((i) => i.id))
  for (const chat of chats) {
    if (!existingChats.has(chat.id)) await write({ action: 'save', chat })
  }
  for (const image of images) {
    if (!existingImages.has(image.id)) await write({ action: 'importImage', image })
  }
}
