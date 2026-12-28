import test from 'node:test'
import assert from 'node:assert/strict'
import route from '../api/generate.js'
import { authorization } from './login.mjs'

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
      headers: {
        authorization,
        'content-type': 'application/json',
        'x-provider-key': fakeKey,
        ...headers,
      },
      body: JSON.stringify({ ...prompt, ...opts }),
    }),
  )
}

test('method, origin, credentials, model, provider and messages are checked', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', () => {
    throw Error()
  })
  const get = new Request('https://test.invalid/', { headers: { authorization } })
  assert.equal((await route.fetch(get)).status, 405)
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
    assert.ok(!JSON.stringify(upstream.init).includes(authorization))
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

const encoded =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const photo = 'data:image/png;base64,' + encoded
const photoMessages = [{ role: 'user', content: 'What is this?', images: [photo] }]
test('rejects remote, malformed, oversized, excessive and non-user image inputs before fetch', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', () => {
    throw new Error()
  })
  for (const images of [
    [null],
    ['https://example.com/1.png'],
    ['data:image/svg+xml;base64,' + encoded],
    ['data:image/jpeg;base64,' + encoded],
    Array(5).fill(photo),
    ['data:image/png;base64,' + 'a'.repeat(620000)],
  ]) {
    const res = await ask({ messages: [{ ...photoMessages[0], images }] })
    assert.ok([400, 413].includes(res.status))
  }
  assert.equal(
    (await ask({ messages: [{ ...photoMessages[0], role: 'assistant' }, prompt.messages[0]] })).status,
    400,
  )
  assert.equal((await ask({ provider: 'deepseek', messages: photoMessages })).status, 400)
  assert.equal(mock.mock.callCount(), 0)
})
test('images are translated for each vision API without sending user-supplied properties', async (t) => {
  let payload
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    payload = JSON.parse(init.body)
    return new Response('data: [DONE]\n')
  })
  for (const provider of ['grok', 'openai', 'claude', 'gemini', 'mistral']) {
    const res = await ask({ provider, messages: [{ ...photoMessages[0], extra: 'injected' }] })
    await res.text()
    assert.equal(res.status, 200)
    assert.doesNotMatch(JSON.stringify(payload), /injected/)
    assert.match(JSON.stringify(payload), /What is this/)
    if (provider === 'claude')
      assert.deepEqual(payload.messages[0].content[0].source, {
        type: 'base64',
        media_type: 'image/png',
        data: encoded,
      })
    else if (provider === 'gemini')
      assert.deepEqual(payload.contents[0].parts[0].inlineData, { mimeType: 'image/png', data: encoded })
    else if (provider === 'mistral')
      assert.deepEqual(payload.messages[0].content[0], { type: 'image_url', image_url: photo })
    else assert.deepEqual(payload.input[0].content[0], { type: 'input_image', image_url: photo })
  }
})

test('Grok 4.3 uses a single scoped image tool and returns the proposed prompt once', async (t) => {
  let request
  const item = {
    type: 'function_call',
    name: 'prepare_image',
    arguments: JSON.stringify({ prompt: 'A tiny island', ignore: 'No' }),
  }
  const events = [
    { type: 'response.output_item.done', item },
    { type: 'response.completed', response: { output: [item] } },
  ]
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    request = JSON.parse(init.body)
    return new Response(events.map((e) => 'data: ' + JSON.stringify(e) + '\n\n').join(''))
  })
  const res = await ask({ provider: 'grok', model: 'grok-4.3', allowImageTool: true })
  assert.equal(request.model, 'grok-4.3')
  assert.equal(request.tools[0].name, 'prepare_image')
  assert.deepEqual(
    (await res.text())
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s)),
    [{ imagePrompt: 'A tiny island' }, { done: true }],
  )
  const plain = await ask({ provider: 'grok', allowImageTool: false })
  assert.equal(request.tools, undefined)
  assert.doesNotMatch(await plain.text(), /tiny island/)
})

test('Grok image creation and edits use the correct endpoints and base64 output', async (t) => {
  let path, body
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    path = new URL(url).pathname
    body = JSON.parse(init.body)
    return Response.json({ data: [{ b64_json: encoded }] })
  })
  for (const n of [0, 1, 2]) {
    const res = await ask({
      provider: 'grok',
      model: 'grok-imagine-image',
      mode: 'image',
      messages: [{ role: 'user', content: 'Draw the sea', images: Array(n).fill(photo) }],
    })
    assert.equal(path, n ? '/v1/images/edits' : '/v1/images/generations')
    assert.equal(body.model, 'grok-imagine-image')
    assert.equal(body.response_format, 'b64_json')
    if (n === 1) assert.equal(body.image.url, photo)
    if (n === 2)
      assert.deepEqual(
        body.images.map((i) => i.url),
        [photo, photo],
      )
    assert.equal(Buffer.from(await res.arrayBuffer()).toString('base64'), encoded)
  }
})
test('OpenAI receives reference photos via multipart, Gemini via inlineData', async (t) => {
  let request
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    request = { url, ...init }
    return Response.json({ data: [{ b64_json: encoded }] })
  })
  for (const provider of ['openai', 'gemini']) {
    const res = await ask({ provider, mode: 'image', messages: photoMessages })
    await res.arrayBuffer()
    if (provider === 'openai') {
      assert.match(request.url, /images\/edits$/)
      assert.equal(request.headers['Content-Type'], undefined)
      assert.equal(request.body.get('image[]').type, 'image/png')
      assert.equal(request.body.get('prompt'), 'What is this?')
    } else {
      const body = JSON.parse(request.body)
      assert.equal(body.contents[0].parts[0].inlineData.data, encoded)
      assert.ok(body.generationConfig.responseModalities.includes('IMAGE'))
    }
  }
})
