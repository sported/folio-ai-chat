// This function has no credentials or database of its own. Never log request bodies,
// headers, or upstream errors. Some providers repeat part of a rejected key in errors.
const hosts = {
  openai: 'https://api.openai.com/v1',
  claude: 'https://api.anthropic.com/v1',
  grok: 'https://api.x.ai/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  deepseek: 'https://api.deepseek.com',
  mistral: 'https://api.mistral.ai/v1',
}

function reply(error, status = 400) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })
}

function failure(status) {
  if (status === 401 || status === 403) return 'Check your API key and access to this model in API keys.'
  if (status === 402) return 'Your provider needs billing or more credits before you can use this model.'
  if (status === 429)
    return 'Your provider’s rate or spending limit was reached. Check your balance or try again later.'
  if (status === 404) return 'Model unavailable. Select another model or check your custom model ID.'
  if (status === 413) return 'This chat is too long for the model. Try a shorter prompt or a new chat.'
  if (status >= 500) return 'The provider is unavailable right now. Try again in a moment.'
  return 'The provider declined the request. Check your key, model and prompt, then try again.'
}

function upstream(provider, model, mode, messages, key) {
  const base = hosts[provider]
  const headers = { 'Content-Type': 'application/json' }
  const image = mode === 'image'
  const prompt = messages.at(-1).content
  if (provider === 'gemini') {
    headers['x-goog-api-key'] = key
    const op = image ? 'generateContent' : 'streamGenerateContent?alt=sse'
    const contents = (image ? messages.slice(-1) : messages).map(({ role, content }) => ({
      role: role === 'user' ? 'user' : 'model',
      parts: [{ text: content }],
    }))
    const body = image
      ? { contents, generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }
      : { contents }
    return { url: base + '/models/' + model + ':' + op, headers, body }
  }
  if (provider === 'claude') {
    headers['x-api-key'] = key
    headers['anthropic-version'] = '2023-06-01'
    return {
      url: base + '/messages',
      headers,
      body: { model, messages, max_tokens: 8192, stream: true },
    }
  }
  headers.Authorization = 'Bearer ' + key
  if (image) {
    const options = provider === 'grok' ? { response_format: 'b64_json' } : { output_format: 'jpeg' }
    return { url: base + '/images/generations', headers, body: { model, prompt, n: 1, ...options } }
  }
  if (provider === 'openai' || provider === 'grok') {
    return {
      url: base + '/responses',
      headers,
      body: { model, input: messages, store: false, stream: true },
    }
  }
  return { url: base + '/chat/completions', headers, body: { model, messages, stream: true } }
}

// Only forward displayable text. Drop tool calls, reasoning, metadata and raw errors.
function textResponse(body) {
  let buffer = '',
    finished = false,
    failed = false
  const encoder = new TextEncoder()
  function emit(controller, record) {
    controller.enqueue(encoder.encode(JSON.stringify(record) + '\n'))
  }
  function consume(line, controller) {
    if (!line.startsWith('data:') || failed) return
    const payload = line.slice(5).trim()
    if (!payload) return
    if (payload === '[DONE]') {
      finished = true
      return
    }
    let event
    try {
      event = JSON.parse(payload)
    } catch {
      failed = true
      return
    }
    const candidate = event.candidates?.[0]
    const choice = event.choices?.[0]
    if (
      event.error ||
      event.type === 'error' ||
      event.type === 'response.failed' ||
      event.type === 'response.incomplete' ||
      event.promptFeedback?.blockReason ||
      (candidate?.finishReason && candidate.finishReason !== 'STOP') ||
      (choice?.finish_reason && choice.finish_reason !== 'stop') ||
      event.delta?.stop_reason === 'max_tokens'
    )
      failed = true
    if (
      event.type === 'response.completed' ||
      event.type === 'message_stop' ||
      choice?.finish_reason === 'stop' ||
      candidate?.finishReason === 'STOP'
    )
      finished = true
    const text =
      event.type === 'response.output_text.delta'
        ? event.delta
        : event.type === 'response.refusal.delta'
          ? event.delta
          : event.type === 'content_block_delta'
            ? event.delta?.text
            : (candidate?.content?.parts
                ?.filter((p) => !p.thought)
                .map((p) => p.text)
                .join('') ?? choice?.delta?.content)
    if (typeof text === 'string' && text) emit(controller, { text })
  }
  const stream = body.pipeThrough(new TextDecoderStream()).pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        const lines = (buffer + chunk).split('\n')
        buffer = lines.pop()
        for (const line of lines) consume(line, controller)
      },
      flush(controller) {
        if (buffer) consume(buffer, controller)
        emit(
          controller,
          finished && !failed
            ? { done: true }
            : { error: 'The provider ended the reply early. Try again or revise the prompt.' },
        )
      },
    }),
  )
  return new Response(stream, {
    headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store, no-transform' },
  })
}

async function imageResponse(response) {
  const data = await response.json()
  const parts = data.candidates?.[0]?.content?.parts
  const raw =
    parts?.find((p) => !p.thought && p.inlineData)?.inlineData?.data ?? data.data?.[0]?.b64_json
  if (typeof raw !== 'string' || !raw)
    return reply('No image was returned. Try a different prompt or image model.', 422)
  const bytes = Buffer.from(raw, 'base64')
  const type =
    bytes[0] === 255 && bytes[1] === 216
      ? 'jpeg'
      : bytes.toString('ascii', 1, 4) === 'PNG'
        ? 'png'
        : bytes.toString('ascii', 8, 12) === 'WEBP'
          ? 'webp'
          : ''
  if (!type) return reply('Unsupported image format returned by provider.', 502)
  let offset = 0
  const stream = new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) return controller.close()
      controller.enqueue(bytes.subarray(offset, offset + 65536))
      offset += 65536
    },
  })
  return new Response(stream, {
    headers: { 'Content-Type': 'image/' + type, 'Cache-Control': 'no-store' },
  })
}

export default {
  async fetch(request) {
    if (request.method !== 'POST') return reply('Use POST.', 405)
    const { headers } = request
    if (headers.get('sec-fetch-site') === 'cross-site') return reply('Cross-site request denied.', 403)
    if (headers.get('content-type')?.split(';')[0] !== 'application/json')
      return reply('Expected JSON.', 415)
    if (Number(headers.get('content-length')) > 2000000) return reply('Request too large.', 413)
    const key = headers.get('x-provider-key')
    if (!key || !/^[!-~]{5,2048}$/.test(key)) return reply('Enter a valid API key.', 401)
    const data = await request.json().catch(() => null)
    const { provider, model, mode, messages } = data ?? {}
    if (
      typeof provider !== 'string' ||
      !Object.hasOwn(hosts, provider) ||
      typeof model !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/.test(model) ||
      !['chat', 'image'].includes(mode) ||
      (mode === 'image' && !['openai', 'grok', 'gemini'].includes(provider))
    )
      return reply('Invalid model or provider.')
    if (
      !Array.isArray(messages) ||
      messages.length < 1 ||
      messages.length > 100 ||
      messages.some(
        (m) =>
          !m ||
          !['user', 'assistant'].includes(m.role) ||
          typeof m.content !== 'string' ||
          !m.content.trim(),
      ) ||
      messages.at(-1).role !== 'user'
    )
      return reply('Invalid message.')
    const clean = messages.map(({ role, content }) => ({ role, content }))
    if (clean.reduce((n, m) => n + m.content.length, 0) > 250000) return reply('Request too large.', 413)
    const { url, body, headers: outbound } = upstream(provider, model, mode, clean, key)
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: outbound,
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(270000)]),
      })
      if (!response.ok) {
        await response.body?.cancel()
        return reply(failure(response.status), response.status)
      }
      if (mode === 'image') return await imageResponse(response)
      return textResponse(response.body)
    } catch {
      return reply('The provider could not be reached. Try again later.', 502)
    }
  },
}
