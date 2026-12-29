import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { imageType } from './image-type.js'
import { providerVariables } from './providers.js'

const id = z.uuid()
const model = z.object({
  provider: z.enum(Object.keys(providerVariables)),
  id: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/),
  mode: z.enum(['chat', 'image']),
})
const media = z.object({ id, type: z.enum(['image/png', 'image/jpeg', 'image/webp']) })
const message = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  model,
  pictures: z
    .array(z.object({ name: z.string(), blob: media }))
    .max(4)
    .optional(),
  imageId: id.optional(),
  imagePrompt: z.string().optional(),
  freshImage: z.boolean().optional(),
  proposalIndex: z.int().nonnegative().optional(),
  error: z.string().optional(),
  file: z.object({ name: z.string(), content: z.string().max(100000) }).optional(),
})
const chat = z.object({
  id,
  title: z.string().min(1).max(120),
  model,
  updated: z.int().nonnegative(),
  messages: z.array(message).min(1),
})
const artwork = z.object({
  id,
  chatId: id,
  created: z.int().nonnegative(),
  model,
  prompt: z.string(),
  blob: media,
})

// Only persist known fields. In particular no credentials, request headers or storage URLs.
export const mutation = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('save'),
    chat,
    revision: id.optional(),
    image: artwork.optional(),
    includeMemory: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('saveMemory'),
    enabled: z.boolean(),
    items: z.array(z.string().trim().min(1).max(240)).max(20),
    revision: id.optional(),
  }),
  z.object({ action: z.literal('importImage'), image: artwork }),
  z.object({ action: z.literal('deleteChat'), id, revision: id }),
  z.object({ action: z.literal('deleteImage'), id }),
])
export const upload = z.object({ id, data: z.string() })
export const part = z.uuid()
export const invalid = () => new WorkspaceError(400, 'Invalid workspace change.')
export const conflict = () =>
  new WorkspaceError(409, 'This item changed in another tab. Reload Folio to see the latest version.')
export class WorkspaceError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function references(doc) {
  const result = new Map()
  function add(blob) {
    if (result.has(blob.id) && result.get(blob.id) !== blob.type) throw invalid()
    result.set(blob.id, blob.type)
  }
  for (const image of doc.images) add(image.blob)
  for (const chat of doc.chats)
    for (const message of chat.messages) for (const picture of message.pictures ?? []) add(picture.blob)
  return result
}

function change(current, action, revision) {
  let { chats, images, memory } = current
  if (action.action === 'saveMemory') {
    if (memory?.revision !== action.revision) throw conflict()
    if (new Set(action.items.map((item) => item.toLowerCase())).size !== action.items.length)
      throw invalid()
    memory = { enabled: action.enabled, items: action.items, revision }
  }
  if (action.action === 'save' || action.action === 'deleteChat') {
    const id = action.action === 'save' ? action.chat.id : action.id
    const previous = chats.find((c) => c.id === id)
    if (previous?.revision !== action.revision) throw conflict()
    chats = chats.filter((c) => c.id !== id)
    if (action.action === 'save') {
      if (action.image && action.image.chatId !== id) throw invalid()
      chats.unshift({ ...action.chat, revision })
    }
  }
  if (action.image) {
    if (images.some((i) => i.id === action.image.id)) throw conflict()
    images = [action.image, ...images]
  }
  if (action.action === 'deleteImage') images = images.filter((i) => i.id !== action.id)
  return { chats, images, memory }
}

const root = process.env.VERCEL_ENV === 'preview' ? 'folio-preview/v1/' : 'folio/v1/'
export const indexPath = root + 'workspace.json'
export const mediaPath = (id) => root + 'media/' + id
export const partPath = (id) => root + 'temporary/' + id
// Use the stored representation. CDN compression can change a JSON response's
// ETag, which would make a later conditional write fail even with no concurrent edit.
export const readOptions = {
  access: 'private',
  useCache: false,
  headers: { 'Accept-Encoding': 'identity' },
}
export const writeOptions = { access: 'private', addRandomSuffix: false, allowOverwrite: false }

export async function snapshot(storage) {
  const file = await storage.get(indexPath, readOptions)
  if (!file) return { doc: { chats: [], images: [] } }
  const doc = await new Response(file.stream).json()
  if (!Array.isArray(doc.chats) || !Array.isArray(doc.images) || !file.blob.etag)
    throw Error('Invalid workspace')
  return { doc, etag: file.blob.etag }
}

export async function update(storage, body) {
  const action = mutation.parse(body)
  const uploads = z.array(upload).parse(body.uploads ?? [])
  const revision = randomUUID()
  const created = new Set()
  // Keep binary files separate. A compare-and-swap on the JSON manifest commits the change.
  // Retry unrelated concurrent writes, but never overwrite a newer copy of the same chat.
  for (let attempt = 0; attempt < 4; attempt++) {
    const { doc, etag } = await snapshot(storage)
    const next = change(doc, action, revision)
    const before = references(doc)
    const after = references(next)
    const pending = new Map(uploads.map((u) => [u.id, u.data]))
    if (pending.size !== uploads.length) throw invalid()
    const files = []
    for (const [id, type] of after) {
      if (before.get(id) === type) continue
      const data = pending.get(id)
      if (!data || before.has(id)) throw invalid()
      const bytes = Buffer.from(data, 'base64')
      if (imageType(bytes) !== type) throw invalid()
      pending.delete(id)
      if (!created.has(id)) files.push({ id, type, bytes })
    }
    if (pending.size) throw invalid()
    for (const { id, type, bytes } of files) {
      await storage.put(mediaPath(id), bytes, { ...writeOptions, contentType: type })
      created.add(id)
    }
    try {
      await storage.put(indexPath, JSON.stringify(next), {
        ...writeOptions,
        contentType: 'application/json',
        ...(etag ? { allowOverwrite: true, ifMatch: etag } : {}),
      })
    } catch (error) {
      // Only retry a confirmed concurrent modification, never an ambiguous write.
      if (
        error instanceof storage.BlobPreconditionFailedError ||
        (!etag && (await snapshot(storage)).etag)
      )
        continue
      throw error
    }
    const obsolete = [...before.keys()].filter((id) => !after.has(id)).map(mediaPath)
    if (obsolete.length) await storage.del(obsolete)
    // The pre-generation save already loads the newest snapshot. Reuse it to
    // honor edits, deletions and pauses in other tabs without another Blob read.
    return action.includeMemory ? { revision, memory: next.memory } : { revision }
  }
  throw conflict()
}
