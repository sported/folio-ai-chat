import type { PictureInput, Media } from './images'
import * as remote from './cloud'
import { readMemory, type Memory, type StoredMemory } from './memory'
export { StorageError } from './cloud'
import { openDB, type DBSchema } from 'idb'
import type { Provider, Model } from './providers'

export type Message = {
  role: 'assistant' | 'user'
  content: string
  imageId?: string
  pictures?: PictureInput[]
  imagePrompt?: string
  freshImage?: boolean
  proposalIndex?: number
  model: Model
  file?: { name: string; content: string }
  error?: string
}
export type Chat = { id: string; title: string; messages: Message[]; updated: number; model: Model }
export type Artwork = {
  id: string
  chatId: string
  created: number
  model: Model
  prompt: string
  blob: Media
}
export type Keys = Partial<Record<Provider, string | true>>
let cloud = false
let serverProviders: Provider[] = []
const browserKeys = new Set<Provider>()
export const hasServerKey = (provider: Provider) => serverProviders.includes(provider)
export const hasBrowserKey = (provider: Provider) => browserKeys.has(provider)
export function preferBrowserKey(provider: Provider, enabled: boolean) {
  setSetting('useBrowserKey.' + provider, enabled)
}

interface Database extends DBSchema {
  chats: { key: string; value: Chat }
  art: { key: string; value: Artwork }
  device: { key: string; value: CryptoKey }
  credentials: {
    key: Provider
    value: { iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer; hint: string }
  }
}
let connection: ReturnType<typeof openDB<Database>> | undefined
function database() {
  return (connection ??= openDB<Database>('folio', 1, {
    upgrade(db) {
      db.createObjectStore('chats', { keyPath: 'id' })
      db.createObjectStore('art', { keyPath: 'id' })
      db.createObjectStore('device')
      db.createObjectStore('credentials')
    },
  }))
}

// IndexedDB can store a non-extractable CryptoKey without converting it to text.
// This protects against accidental disclosure, not access to an unlocked browser.
async function deviceKey() {
  const db = await database()
  const existing = await db.get('device', 'key')
  if (existing) return existing
  const generated = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ])
  const tx = db.transaction('device', 'readwrite')
  const key = await tx.store.get('key')
  if (!key) await tx.store.put(generated, 'key')
  await tx.done
  return key ?? generated
}
const encoder = new TextEncoder()
export async function writeKey(provider: Provider, value: string) {
  const db = await database()
  if (!value) {
    await db.delete('credentials', provider)
    preferBrowserKey(provider, false)
    return
  }
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(provider) },
    await deviceKey(),
    encoder.encode(value),
  )
  await db.put(
    'credentials',
    { iv, ciphertext, hint: value.length > 8 ? value.slice(-4) : '••••' },
    provider,
  )
  preferBrowserKey(provider, hasServerKey(provider))
}
export async function readKey(provider: Provider) {
  const record = await (await database()).get('credentials', provider)
  if (!record) return
  const value = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: record.iv, additionalData: encoder.encode(provider) },
    await deviceKey(),
    record.ciphertext,
  )
  return new TextDecoder().decode(value)
}
export async function listKeys(): Promise<Keys> {
  const tx = (await database()).transaction('credentials')
  const keys: Keys = {}
  browserKeys.clear()
  for (let c = await tx.store.openCursor(); c; c = await c.continue()) {
    browserKeys.add(c.key)
    keys[c.key] = c.value.hint
  }
  // A key remembered before this deployment must not silently shadow the server.
  for (const id of serverProviders)
    if (!keys[id] || !getSetting('useBrowserKey.' + id, false)) keys[id] = true
  return keys
}
// Keep local-only details out of both the credentials store and the history
// import. Cloud workspaces never read or write this browser database.
interface MemoryDatabase extends DBSchema {
  profile: { key: string; value: StoredMemory }
}
let localProfile: ReturnType<typeof openDB<MemoryDatabase>> | undefined
function memoryDatabase() {
  return (localProfile ??= openDB<MemoryDatabase>('folio-memory', 1, {
    upgrade(db) {
      db.createObjectStore('profile')
    },
  }))
}
async function localMemory() {
  return readMemory(await (await memoryDatabase()).get('profile', 'memory'))
}
export async function saveMemory(memory: Memory): Promise<Memory> {
  if (cloud) return remote.saveMemory(memory)
  const tx = (await memoryDatabase()).transaction('profile', 'readwrite')
  const previous = await tx.store.get('memory')
  if (previous?.revision !== memory.revision)
    throw new remote.StorageError(
      'Memory changed in another tab. Reload Folio to see the latest version.',
    )
  const next = { ...memory, revision: crypto.randomUUID() }
  await tx.store.put(next, 'memory')
  await tx.done
  return next
}

export async function loadWorkspace() {
  const state = await remote.readWorkspace()
  cloud = state.cloud
  serverProviders = state.providers
  const db = await database()
  const keys = await listKeys()
  const chats = cloud ? state.chats : await db.getAll('chats')
  const images = cloud ? state.images : await db.getAll('art')
  const localCount =
    cloud && !getSetting('imported', false) ? (await db.count('chats')) + (await db.count('art')) : 0
  return {
    cloud,
    memory: cloud ? readMemory(state.memory) : await localMemory(),
    localCount,
    chats: chats.sort((a, b) => b.updated - a.updated),
    images: images.sort((a, b) => b.created - a.created),
    keys,
  }
}

export async function importHistory() {
  if (!cloud) return
  const db = await database()
  await remote.importLocal(await db.getAll('chats'), await db.getAll('art'))
  setSetting('imported', true)
}
export async function saveChat(chat: Chat, image?: Artwork, includeMemory = false) {
  if (cloud) {
    const memory = await remote.saveChat(chat, image, includeMemory)
    if (includeMemory) return readMemory(memory)
    return
  }
  const db = await database()
  const tx = db.transaction(['chats', 'art'], 'readwrite')
  await Promise.all([
    tx.objectStore('chats').put(chat),
    image && tx.objectStore('art').put(image),
    tx.done,
  ])
  if (includeMemory) return localMemory()
}
export async function removeChat(id: string) {
  if (cloud) return remote.removeChat(id)
  await (await database()).delete('chats', id)
}
export async function removeImage(id: string) {
  if (cloud) return remote.removeImage(id)
  await (await database()).delete('art', id)
}
export function getSetting<T>(key: string, init: T): T {
  try {
    const value = localStorage.getItem('folio.' + key)
    return value ? JSON.parse(value) : init
  } catch {
    return init
  }
}
export function setSetting(key: string, value: unknown) {
  try {
    localStorage.setItem('folio.' + key, JSON.stringify(value))
  } catch {
    /* preferences are optional */
  }
}
