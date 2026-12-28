import test from 'node:test'
import assert from 'node:assert/strict'
import route from '../api/generate.js'

const fakeKey = 'test-key-not-a-credential'
const prompt = {
  provider: 'openai',
  model: 'test-model',
  mode: 'chat',
  messages: [{ role: 'user', content: 'hey' }],
}
function ask(opts = {}, headers = {}) {
  return route.fetch(
    new Request('https://test.invalid/api/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-provider-key': fakeKey, ...headers },
      body: JSON.stringify({ ...prompt, ...opts }),
    }),
  )
}

test('method, origin, credentials, model, provider and messages are checked', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', () => {
    throw Error()
  })
  assert.equal((await route.fetch(new Request('https://test.invalid/'))).status, 405)
  assert.equal((await ask({}, { 'x-provider-key': '' })).status, 401)
  assert.equal((await ask({}, { 'sec-fetch-site': 'cross-site' })).status, 403)
  for (const opts of [
    { provider: 'toString' },
    { provider: 'unknown' },
    { model: '../x' },
    { provider: 'claude', mode: 'image' },
    { messages: [] },
    { messages: [{ role: 'developer', content: 'oops' }] },
  ]) {
    assert.equal((await ask(opts)).status, 400)
  }
  assert.equal(mock.mock.callCount(), 0)
})

test('key material and raw errors are not reflected', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('incorrect key: ' + fakeKey, { status: 401 }),
  )
  const res = await ask()
  assert.equal(res.status, 401)
  assert.ok(!(await res.text()).includes(fakeKey))
  assert.equal(res.headers.get('cache-control'), 'no-store')
})

for (const [provider, domain] of Object.entries({
  openai: 'api.openai.com',
  claude: 'api.anthropic.com',
  grok: 'api.x.ai',
  gemini: 'generativelanguage.googleapis.com',
  mistral: 'api.mistral.ai',
  deepseek: 'api.deepseek.com',
})) {
  test('streaming chat with ' + provider, async (t) => {
    const deltas = {
      claude: [
        { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hello' } },
        { type: 'message_stop' },
      ],
      gemini: [
        {
          candidates: [
            {
              content: { parts: [{ thought: true, text: 'hidden' }, { text: 'Hello' }] },
              finishReason: 'STOP',
            },
          ],
        },
      ],
      responses: [
        { type: 'response.output_text.delta', delta: 'Hello' },
        { type: 'response.completed' },
      ],
      compat: [{ choices: [{ delta: { content: 'Hello' } }] }, { choices: [{ finish_reason: 'stop' }] }],
    }
    const data =
      deltas[provider] ?? (['openai', 'grok'].includes(provider) ? deltas.responses : deltas.compat)
    let upstream
    t.mock.method(globalThis, 'fetch', async (url, init) => {
      upstream = { url, init }
      const stream = data.map((d) => 'data: ' + JSON.stringify(d) + '\r\n\r\n').join('')
      return new Response(
        new ReadableStream({
          start(c) {
            for (const p of [stream.slice(0, 17), stream.slice(17)])
              c.enqueue(new TextEncoder().encode(p))
            c.close()
          },
        }),
      )
    })
    const res = await ask({ provider })
    assert.equal(res.status, 200)
    assert.equal(new URL(upstream.url).hostname, domain)
    assert.equal(upstream.init.redirect, 'error')
    assert.ok(!upstream.init.body.includes(fakeKey))
    assert.ok(Object.values(upstream.init.headers).some((v) => v.includes(fakeKey)))
    assert.deepEqual(
      (await res.text())
        .trim()
        .split('\n')
        .map((x) => JSON.parse(x)),
      [{ text: 'Hello' }, { done: true }],
    )
  })
}
for (const provider of ['openai', 'grok', 'gemini']) {
  test('binary image returned for ' + provider, async (t) => {
    const bytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    )
    const data = bytes.toString('base64')
    t.mock.method(globalThis, 'fetch', async () =>
      Response.json(
        provider === 'gemini'
          ? { candidates: [{ content: { parts: [{ inlineData: { data } }] } }] }
          : { data: [{ b64_json: data }] },
      ),
    )
    const res = await ask({ provider, mode: 'image' })
    assert.equal(res.headers.get('content-type'), 'image/png')
    assert.ok(Buffer.from(await res.arrayBuffer()).equals(bytes))
  })
}
