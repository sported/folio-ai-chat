import test from 'node:test'
import assert from 'node:assert/strict'
import { imageBrief } from '../src/imageContext.ts'

const model = { provider: 'openai', mode: 'image', id: 'gpt-image-2' }
const chat = { ...model, mode: 'chat' }
const user = (content) => ({ model, role: 'user', content })
const output = (id) => ({ model, role: 'assistant', content: '', imageId: id })
const art = [{ model, id: 'one', blob: new Blob(['placeholder']) }]
const history = [user('Draw a dark blue boat'), output('one')]

test('no prior visual crosses providers, a removed picture or a fresh request', () => {
  const ask = user('Generate the same image again')
  const switched = imageBrief(history, art, { ...model, provider: 'grok' }, ask)
  assert.equal(switched.contextual, false)
  const deleted = imageBrief([...history, user('Add sails'), output('two')], art, model, ask)
  assert.deepEqual(deleted.pictures, [])
  const fresh = imageBrief(history, art, model, { ...ask, freshImage: true })
  assert.equal(fresh.contextual, false)
  assert.equal(fresh.prompt, ask.content)
  const upload = [{ name: 'new', blob: new Blob(['different']) }]
  const replacement = imageBrief(history, art, model, {
    ...user('Turn this into a watercolor'),
    pictures: upload,
  })
  assert.deepEqual(replacement.pictures, upload)
  assert.equal(replacement.contextual, false)
})

test('do not send a failed prompt, a stale attachment, or text from before a provider switch', () => {
  const failed = [
    { ...user('private'), pictures: [{ name: 'failed', blob: new Blob() }] },
    { ...output('two'), error: 'failed' },
  ]
  const revision = imageBrief([...history, ...failed], art, model, user('Add sails'))
  assert.doesNotMatch(revision.prompt, /private/)
  assert.equal(revision.pictures[0].blob, art[0].blob)
  const afterSwitch = [
    ...history,
    { ...user('do not send'), model: { ...chat, provider: 'grok' } },
    { ...user('Recent red tulips'), model: chat },
  ]
  const next = imageBrief(afterSwitch, art, model, user('Draw it'))
  assert.deepEqual(next.pictures, [])
  assert.match(next.prompt, /tulips/)
  assert.doesNotMatch(next.prompt, /boat|do not send/)
})

test('do not create a context-dependent picture without a description or a reference', () => {
  for (const text of [
    'Generate an image',
    'Draw it',
    'Generate an image based on the description above',
    '/image',
    '/image this',
  ]) {
    assert.equal(imageBrief([], [], model, user(text)).missing, true, text)
  }
})

test('context stays bounded, keeps the most recent direction and excludes file contents', () => {
  const discussion = Array.from({ length: 20 }, (_, i) => ({
    ...user('Scene ' + i + ' ' + 'a'.repeat(5000)),
    model: chat,
    file: { name: 'private', content: 'private file' },
  }))
  const request = 'Draw it in watercolor'
  const brief = imageBrief(discussion, art, model, user(request))
  assert.match(brief.prompt, /Scene 19/)
  assert.doesNotMatch(brief.prompt, /Scene 0|private file/)
  assert.ok(brief.prompt.endsWith(request))
  assert.ok(brief.prompt.length < 4800)
})
