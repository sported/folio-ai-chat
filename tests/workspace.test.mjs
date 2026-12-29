import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { authorization } from './login.mjs'
import { memoryWorkspace } from './blob-memory.mjs'
import { indexPath, mediaPath } from '../server/workspace.js'
import generate from '../api/generate.js'

const model = { provider: 'grok', id: 'grok-4.3', mode: 'chat' }
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
function chat() {
  return {
    id: randomUUID(),
    title: 'Sample',
    updated: 5,
    model,
    messages: [{ role: 'user', model, content: 'Hello' }],
  }
}
function fixture() {
  const { files, storage, handler } = memoryWorkspace()
  const call = (data, path = '', extra = {}) =>
    handler(
      new Request('https://folio.example/api/workspace' + path, {
        method: data ? 'POST' : 'GET',
        headers: { authorization, 'content-type': 'application/json', ...extra },
        body: data && (Buffer.isBuffer(data) ? data : JSON.stringify(data)),
      }),
    )
  return { call, files, storage }
}

test('stores only workspace fields, fetches private image bytes and deletes references independently', async () => {
  const { call, files } = fixture()
  const first = chat()
  const input = { id: randomUUID(), type: 'image/png' }
  first.messages[0].pictures = [{ name: 'reference', blob: input }]
  const image = {
    id: randomUUID(),
    blob: { ...input, id: randomUUID() },
    model,
    chatId: first.id,
    created: 10,
    prompt: 'painting',
  }
  first.messages.push({ role: 'assistant', content: '', model, imageId: image.id })
  const save = await call({
    action: 'save',
    chat: { ...first, token: 'sensitive' },
    image,
    uploads: [input, image.blob].map(({ id }) => ({ id, data: png })),
  })
  assert.equal(save.status, 200)
  const { revision } = await save.json()
  const manifest = files.get(indexPath).data
  assert.doesNotMatch(manifest, /sensitive|iVBORw0|Basic/)
  const opened = await call()
  assert.match(opened.headers.get('cache-control'), /no-store/)
  const state = await opened.json()
  assert.deepEqual(state.chats, [{ ...first, revision }])
  assert.deepEqual(state.images, [image])
  const file = await call(null, '?media=' + input.id)
  assert.equal(file.headers.get('content-type'), 'image/png')
  assert.equal(Buffer.from(await file.arrayBuffer()).toString('base64'), png)
  assert.equal((await call({ action: 'deleteChat', id: first.id, revision })).status, 200)
  assert.equal(files.has(mediaPath(input.id)), false)
  assert.equal(files.has(mediaPath(image.blob.id)), true)
  assert.equal((await call({ action: 'deleteImage', id: image.id })).status, 200)
  assert.equal((await call(null, '?media=' + image.blob.id)).status, 404)
  assert.equal(files.size, 1)
})

test('concurrent independent writes survive, stale edits and deletions do not replace newer work', async () => {
  const { call } = fixture()
  const a = chat()
  const b = chat()
  const saves = await Promise.all([a, b].map((chat) => call({ action: 'save', chat })))
  for (const save of saves) assert.equal(save.status, 200)
  const { revision } = await saves[0].json()
  a.title = 'Changed'
  const next = await call({ action: 'save', chat: a, revision })
  assert.equal(next.status, 200)
  assert.equal((await call({ action: 'deleteChat', id: a.id, revision })).status, 409)
  assert.equal((await call({ action: 'save', chat: a, revision })).status, 409)
  const state = await (await call()).json()
  assert.equal(state.chats.length, 2)
  assert.equal(state.chats.find((c) => c.id === a.id).title, 'Changed')
})

test('invalid operations, cross-site access, bad media and storage failures do not expose private data', async () => {
  const { call, files, storage } = fixture()
  assert.equal((await call(null, '', { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await call(null, '?media=workspace.json')).status, 400)
  assert.equal((await call({ action: 'deleteChat', id: 'bad' })).status, 400)
  const a = chat()
  const ref = { id: randomUUID(), type: 'image/png' }
  a.messages[0].pictures = [{ name: 'Test', blob: ref }]
  assert.equal(
    (await call({ action: 'save', chat: a, uploads: [{ id: ref.id, data: 'aGVsbG8=' }] })).status,
    400,
  )
  assert.equal(files.size, 0)
  storage.get = async () => {
    throw Error('secret-token')
  }
  const r = await call()
  assert.equal(r.status, 503)
  assert.doesNotMatch(await r.text(), /secret-token/)
})

test('assembles large saves from temporary parts and removes them after use', async () => {
  const { call, files } = fixture()
  const bytes = Buffer.from(JSON.stringify({ action: 'save', chat: chat() }))
  const ids = []
  for (const chunk of [bytes.subarray(0, 13), bytes.subarray(13)]) {
    const { id } = await (
      await call(chunk, '?part=1', { 'content-type': 'application/octet-stream' })
    ).json()
    ids.push(id)
  }
  assert.equal((await call({ parts: ids })).status, 200)
  assert.equal(files.size, 1)
  assert.ok(files.has(indexPath))
})

test('configured providers are detected without returning their server keys to the browser', async (t) => {
  const { call } = fixture()
  process.env.XAI = 'provider-mock-only'
  t.after(() => delete process.env.XAI)
  const state = await (await call()).json()
  assert.ok(state.providers.includes('grok'))
  assert.doesNotMatch(JSON.stringify(state), /provider-mock-only/)
  let sent
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    sent = options.headers.Authorization
    return new Response('unauthorized', { status: 401 })
  })
  const response = await generate.fetch(
    new Request('https://folio.example/api/generate', {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify({
        provider: 'grok',
        mode: 'chat',
        model: model.id,
        messages: [{ role: 'user', content: 'hey' }],
      }),
    }),
  )
  assert.equal(sent, 'Bearer provider-mock-only')
  assert.doesNotMatch(await response.text(), /provider-mock-only/)
})

test('memory survives concurrent chat changes, has its own revision and never reappears after removal', async () => {
  const { call, files } = fixture()
  const first = chat()
  const action = { action: 'saveMemory', text: '  I prefer Celsius.  ', enabled: true }
  const [chatSave, memorySave] = await Promise.all([
    call({ action: 'save', chat: first }),
    call({ ...action, extraneous: 'private-placeholder' }),
  ])
  assert.equal(chatSave.status, 200)
  assert.equal(memorySave.status, 200)
  const { revision } = await memorySave.json()
  const chatRevision = (await chatSave.json()).revision
  const saved = await (await call()).json()
  assert.deepEqual(saved.memory, { text: 'I prefer Celsius.', enabled: true, revision })
  assert.equal(saved.chats.length, 1)
  assert.doesNotMatch(files.get(indexPath).data, /private-placeholder/)
  const paused = await call({ ...action, enabled: false, revision })
  assert.equal(paused.status, 200)
  const pausedRevision = (await paused.json()).revision
  const retry = await call({ action: 'save', chat: first, revision: chatRevision, includeMemory: true })
  const next = await retry.json()
  assert.equal(next.memory.enabled, false)
  assert.equal(next.memory.revision, pausedRevision)
  assert.equal((await call({ ...action, revision })).status, 409)
  assert.equal((await call({ action: 'deleteChat', id: first.id, revision: next.revision })).status, 200)
  assert.deepEqual((await (await call()).json()).memory.text, 'I prefer Celsius.')
  assert.equal((await call({ ...action, text: '', revision: pausedRevision })).status, 200)
  assert.equal((await call({ ...action, revision: pausedRevision })).status, 409)
  assert.doesNotMatch(files.get(indexPath).data, /Celsius/)
})

test('an invalid or cross-site memory write cannot change the workspace', async () => {
  const { call, files } = fixture()
  const update = { action: 'saveMemory', enabled: true, text: 'My name is Sana.' }
  assert.equal((await call(update, '', { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await call(update, '', { authorization: 'Basic invalid' })).status, 401)
  for (const text of [
    undefined,
    null,
    ['a'],
    'x'.repeat(5001),
    '🌿'.repeat(5001),
    { text: 'invalid' },
  ]) {
    assert.equal((await call({ ...update, text })).status, 400)
  }
  assert.equal((await call({ ...update, enabled: 'yes' })).status, 400)
  assert.equal(files.size, 0)
})

test('one profile replaces the old list with the same revision check and supports 5,000 characters', async () => {
  const { files, call } = fixture()
  const revision = randomUUID()
  const original = { chats: [], images: [], memory: { items: ['A', 'B'], enabled: false, revision } }
  files.set(indexPath, {
    data: JSON.stringify(original),
    etag: randomUUID(),
    contentType: 'application/json',
  })
  const text = 'A\n\nB' + '🌿'.repeat(4996)
  const action = { action: 'saveMemory', text, enabled: false }
  assert.equal((await call(action)).status, 409)
  const saved = await call({ ...action, revision })
  assert.equal(saved.status, 200)
  const updated = await saved.json()
  assert.deepEqual((await (await call()).json()).memory, {
    text,
    enabled: false,
    revision: updated.revision,
  })
  assert.equal((await call({ ...action, revision })).status, 409)
})
