import assert from 'node:assert/strict'
import test from 'node:test'
import { Readable } from 'node:stream'
import dns from 'node:dns/promises'
import https from 'node:https'
import route from '../api/image-url.js'
import { authorization } from './login.mjs'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)
const sample = 'https://images.example/photo.png?test=1'
const publicIp = { address: '93.184.216.34', family: 4 }

function importURL(url = sample, headers = {}) {
  return route.fetch(
    new Request('https://folio.example/api/image-url', {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ url }),
    }),
  )
}
function hosts(t, answers) {
  return t.mock.method(dns, 'lookup', async (host) => answers?.[host] ?? [publicIp])
}
function serve(t, handler) {
  return t.mock.method(https, 'get', (url, options, cb) => {
    const { body = png, status = 200, headers = {} } = handler(url, options)
    const response = Readable.from([body])
    response.statusCode = status
    response.headers = { 'content-type': 'image/png', ...headers }
    cb(response)
    return response
  })
}
test('only accepts public HTTPS image requests via same-origin POST', async (t) => {
  const lookup = hosts(t)
  const request = serve(t, () => ({}))
  for (const bad of [
    null,
    123,
    'not a link',
    'http://images.example/photo.png',
    'https://localhost/foo',
    'https://127.0.0.1',
    'https://[::1]/a.jpg',
    'https://user:pass@images.example/foo',
    'https://images.example:8443/foo',
  ]) {
    assert.equal((await importURL(bad)).status, 400)
  }
  assert.equal((await importURL(sample, { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await importURL(sample, { 'content-type': 'text/plain' })).status, 415)
  const get = new Request('https://folio.example/api/image-url', { headers: { authorization } })
  assert.equal((await route.fetch(get)).status, 405)
  assert.equal(lookup.mock.callCount(), 0)
  assert.equal(request.mock.callCount(), 0)
})
test('rejects mixed private and public DNS answers, IPv4, IPv6 and private redirects', async (t) => {
  hosts(t, {
    'private.example': [publicIp, { address: '10.0.0.1', family: 4 }],
    'ipv6.example': [{ address: 'fc00::1', family: 6 }],
    'local.example': [{ address: '169.254.169.254', family: 4 }],
  })
  const request = serve(t, () => ({
    status: 302,
    headers: { location: 'https://local.example/photo.png' },
  }))
  for (const host of ['private', 'ipv6', 'local', 'images']) {
    assert.equal((await importURL('https://' + host + '.example/photo.png')).status, 400)
  }
  assert.equal(request.mock.callCount(), 1)
})
test('uses checked addresses per redirect and leaves out request credentials', async (t) => {
  const target = { address: '2606:4700:4700::1111', family: 6 }
  hosts(t, { 'files.example': [target] })
  const request = serve(t, (url) =>
    url.host === 'images.example'
      ? { status: 307, headers: { location: 'https://files.example/image' } }
      : {},
  )
  const response = await importURL(sample, {
    cookie: 'mock',
    'x-provider-key': 'mock',
  })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'image/png')
  assert.match(response.headers.get('cache-control'), /no-store/)
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), png)
  assert.equal(request.mock.callCount(), 2)
  for (const [i, call] of request.mock.calls.entries()) {
    const [url, options] = call.arguments
    const expected = i === 0 ? publicIp : target
    options.lookup(url.hostname, {}, (err, address, family) => {
      assert.equal(err, null)
      assert.equal(address, expected.address)
      assert.equal(family, expected.family)
    })
    assert.equal(options.agent, false)
    assert.ok(!JSON.stringify(options.headers).includes(authorization))
    assert.doesNotMatch(JSON.stringify(options.headers), /mock/)
  }
})
test('validates actual bytes, dimensions, download size, status and redirect count', async (t) => {
  hosts(t)
  const oversized = Buffer.from(png)
  oversized.writeUInt32BE(16000, 16)
  oversized.writeUInt32BE(16000, 20)
  let reply
  serve(t, () => reply)
  for (const [value, expected] of [
    [{ status: 403 }, 422],
    [{ headers: { 'content-type': 'text/html' } }, 415],
    [{ body: Buffer.from('<html>Not an image</html>') }, 415],
    [{ body: oversized }, 413],
    [{ headers: { 'content-length': '26000000' } }, 413],
    [{ status: 302, headers: { location: '/redirect' } }, 400],
  ]) {
    reply = value
    assert.equal((await importURL()).status, expected)
  }
})
