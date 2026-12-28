import assert from 'node:assert/strict'
import test from 'node:test'
import generate from '../api/generate.js'
import imageUrl from '../api/image-url.js'
import workspace from '../api/workspace.js'
import proxy from '../proxy.js'
import { authorization } from './login.mjs'

const cases = [
  ['/', proxy],
  ['/assets/app.js', proxy],
  ['/api/generate', proxy],
  ['/api/image-url', proxy],
  ['/api/generate', generate.fetch],
  ['/api/image-url', imageUrl.fetch],
  ['/api/workspace', proxy],
  ['/api/workspace', workspace.fetch],
]

function request(path, auth) {
  const headers = new Headers({ 'content-type': 'application/json', 'x-provider-key': 'mock-key' })
  if (auth) headers.set('authorization', auth)
  const post = path.startsWith('/api/')
  return new Request('https://folio.example' + path, {
    headers,
    method: post ? 'POST' : 'GET',
    body: post ? '{}' : undefined,
  })
}

test('no access with missing, malformed or incorrect credentials, even on direct API calls', async () => {
  const otherUser = 'Basic ' + Buffer.from('someone:' + process.env.FOLIO_PASSWORD).toString('base64')
  for (const [path, handler] of cases) {
    for (const auth of [undefined, 'Basic !!!', 'Bearer demo', 'Basic Zm9saW86YmFk', otherUser]) {
      const req = request(path, auth)
      const res = await handler(req)
      assert.equal(res.status, 401)
      assert.match(res.headers.get('www-authenticate'), /^Basic realm="Folio"/)
      assert.match(res.headers.get('cache-control'), /no-store/)
      assert.equal(res.headers.get('x-middleware-next'), null)
      assert.equal(req.bodyUsed, false)
      assert.ok(!(await res.text()).includes(process.env.FOLIO_PASSWORD))
    }
  }
})

test('valid login continues, without echoing credentials to the browser', async () => {
  for (const [path] of cases) {
    const res = proxy(request(path, authorization))
    assert.equal(res.headers.get('x-middleware-next'), '1')
    assert.ok(!JSON.stringify([...res.headers]).includes(authorization))
  }
})

test('rotated or missing server password never grants access with old credentials', async () => {
  const original = process.env.FOLIO_PASSWORD
  try {
    for (const [path, handler] of cases) {
      process.env.FOLIO_PASSWORD = 'rotated-test-only'
      assert.equal((await handler(request(path, authorization))).status, 401)
      delete process.env.FOLIO_PASSWORD
      assert.equal((await handler(request(path, authorization))).status, 503)
    }
  } finally {
    process.env.FOLIO_PASSWORD = original
  }
})
