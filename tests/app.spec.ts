import { test, expect, type Page } from '@playwright/test'
const key = 'mock-only-example-123456'
function button(page: Page, name: string | RegExp) {
  return page.getByRole('button', { name, exact: typeof name === 'string' })
}
async function addKey(page: Page, provider = 'OpenAI', value = key) {
  await button(page, 'API keys').first().click()
  await page.getByText(provider, { exact: true }).click()
  await page.getByPlaceholder('Paste API key').fill(value)
  await button(page, 'Save key').click()
  await expect(page.getByText('••••' + value.slice(-4))).toBeVisible()
  await button(page, 'Close').click()
}
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

test.beforeEach(async ({ page }) => {
  // Existing browser-only workflows use an isolated database, even against a deployed app.
  await page.route('**/api/workspace**', (route) =>
    route.fulfill({ json: { cloud: false, providers: [] } }),
  )
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'How can I help you?' })).toBeVisible()
})

test('missing key, ciphertext persistence, streaming text, switching models and searching history', async ({
  page,
}) => {
  const requests: { headers: Record<string, string>; payload: any }[] = []
  await page.route('**/api/generate', async (r) => {
    requests.push({ headers: r.request().headers(), payload: r.request().postDataJSON() })
    await r.fulfill({
      contentType: 'application/x-ndjson',
      body: '{"text":"**Reply** ' + requests.length + '"}\n{"done":true}\n',
    })
  })
  const input = page.getByRole('textbox', { name: 'Message' })
  await input.fill('Test question')
  await input.press('Enter')
  await page.getByPlaceholder('Paste API key').fill(key)
  await button(page, 'Save key').click()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await expect(input).toHaveValue('Test question')
  await input.press('Enter')
  await expect(page.getByText('Reply 1')).toBeVisible()
  expect(requests[0].headers['x-provider-key']).toBe(key)
  expect(requests[0].payload.messages).toEqual([{ role: 'user', content: 'Test question' }])
  await page.reload()
  await expect(page.getByText('Reply 1')).toBeVisible()
  const storage = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const req = indexedDB.open('folio')
      req.onsuccess = () => resolve(req.result)
    })
    const [cred] = await new Promise<any[]>((resolve) => {
      const req = db.transaction('credentials').objectStore('credentials').getAll()
      req.onsuccess = () => resolve(req.result)
    })
    return {
      stored: JSON.stringify([localStorage, sessionStorage, cred]),
      encrypted: cred.ciphertext instanceof ArrayBuffer,
    }
  })
  expect(storage.stored).not.toContain(key)
  expect(storage.encrypted).toBe(true)
  await addKey(page, 'Anthropic · Claude', 'mock-only-anthropic-7777')
  await button(page, /Choose model/).click()
  await button(page, 'Claude Sonnet 4.6').click()
  await input.fill('Follow up')
  await input.press('Enter')
  await expect(page.getByText('Reply 2')).toBeVisible()
  expect(requests[1].headers['x-provider-key']).toBe('mock-only-anthropic-7777')
  expect(requests[1].payload.provider).toBe('claude')
  expect(requests[1].payload.messages.length).toBe(3)
  await button(page, /New chat/).click()
  await button(page, /Search chats/).click()
  await page.getByPlaceholder('Search titles and messages').fill('Follow up')
  await page.getByRole('dialog').getByText('Test question').click()
  await expect(page.getByText('Reply 2')).toBeVisible()
  await button(page, 'Edit Test question').click()
  await page.getByLabel('Chat name').fill('My chat')
  await button(page, 'Save').click()
  await expect(button(page, 'Edit My chat')).toBeAttached()
  await button(page, 'API keys').click()
  await page.getByText('OpenAI', { exact: true }).click()
  await button(page, 'Remove key').click()
  await page.getByText('Confirm removal').click()
  await expect(page.getByText('••••3456')).toHaveCount(0)
})

test('generate an image, reload, delete chat, download saved image, remove from library', async ({
  page,
}) => {
  await page.route('**/api/generate', async (r) => {
    expect(r.request().postDataJSON().mode).toBe('image')
    await r.fulfill({ contentType: 'image/png', body: png })
  })
  await addKey(page, 'xAI · Grok')
  await button(page, 'Create image').click()
  await expect(button(page, /Choose model, Grok Imagine/)).toBeVisible()
  await page.getByLabel('Message', { exact: true }).fill('A red star')
  await button(page, 'Generate image').click()
  await expect(page.getByAltText('A red star')).toBeVisible()
  await page.reload()
  await expect(page.getByAltText('A red star')).toBeVisible()
  await button(page, 'Edit A red star').click()
  await button(page, 'Delete chat').click()
  await button(page, 'Delete').click()
  await button(page, 'Image library').click()
  await page.getByAltText('A red star').click()
  const download = page.waitForEvent('download')
  await page.getByText('Download', { exact: true }).click()
  expect((await download).suggestedFilename()).toMatch(/\.png$/)
  await button(page, 'Delete image').click()
  await button(page, 'Delete').click()
  await expect(page.getByText('No images yet')).toBeVisible()
})
test('mobile navigation, prompt ideas, theme and custom model ID', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await button(page, 'Write').click()
  await page.getByText('Draft an outline for a blog post').click()
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue(
    'Draft an outline for a blog post',
  )
  await button(page, 'Toggle theme').click()
  await button(page, /Choose model/).click()
  await page.getByText('Custom model ID', { exact: true }).click()
  await page.getByPlaceholder('Model ID').fill('custom-1.0')
  await button(page, 'Use').click()
  await expect(button(page, 'Choose model, custom-1.0')).toBeVisible()
  await button(page, 'Open sidebar').click()
  await button(page, 'Image library').click()
  await expect(page.getByText('No images yet')).toBeVisible()
  await button(page, 'Create image').click()
  await expect(button(page, 'Generate image')).toBeVisible()
  await page.reload()
  await expect(page.locator('html')).toHaveClass('dark')
})

test('retry excludes an unsent draft and its attachment', async ({ page }) => {
  const sent: string[] = []
  await page.route('**/api/generate', async (r) => {
    sent.push(r.request().postData()!)
    if (sent.length === 1) await r.fulfill({ status: 429, json: { error: 'Please retry.' } })
    else
      await r.fulfill({
        contentType: 'application/x-ndjson',
        body: '{"text":"Success"}\n{"done":true}\n',
      })
  })
  await addKey(page)
  const input = page.getByRole('textbox', { name: 'Message' })
  await input.fill('First request')
  await input.press('Enter')
  await expect(page.getByText('Please retry.')).toBeVisible()
  await input.fill('Draft')
  await page.locator('input[type=file]').setInputFiles({
    name: 'draft.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Draft attachment'),
  })
  await expect(page.getByText('draft.txt')).toBeVisible()
  await button(page, 'Try again').click()
  await expect(page.getByText('Success')).toBeVisible()
  expect(sent[1]).toEqual(sent[0])
  await expect(input).toHaveValue('Draft')
  await expect(page.getByText('draft.txt')).toBeVisible()
})

async function pasteImage(page: Page) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByRole('textbox', { name: 'Message' }).focus()
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 720
    canvas.height = 480
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#9ac8ea'
    ctx.fillRect(0, 0, 720, 480)
    ctx.fillStyle = '#fa744a'
    ctx.beginPath()
    ctx.arc(340, 250, 100, 0, Math.PI * 2)
    ctx.fill()
    const image = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!)))
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })])
  })
  await page.keyboard.press('Control+v')
  await expect(page.locator('.composer .thumbnail')).toBeVisible()
}
async function observeRequests(page: Page) {
  const requests: any[] = []
  await page.route('**/api/generate', async (r) => {
    const body = r.request().postDataJSON()
    requests.push(body)
    if (body.mode === 'image') await r.fulfill({ contentType: 'image/png', body: png })
    else
      await r.fulfill({
        contentType: 'application/x-ndjson',
        body: '{"text":"A circle."}\n{"done":true}\n',
      })
  })
  return requests
}

test('paste from the system clipboard, preview, remove and ask Grok about it', async ({ page }) => {
  const requests = await observeRequests(page)
  await addKey(page, 'xAI · Grok')
  const input = page.getByRole('textbox', { name: 'Message' })
  await input.fill('What is in this image?')
  await pasteImage(page)
  await expect(input).toHaveValue('What is in this image?')
  await button(page, /Preview image/).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await button(page, 'Close').click()
  await button(page, /Remove image/).click()
  await expect(page.locator('.thumbnail')).toHaveCount(0)
  await pasteImage(page)
  await button(page, 'Send message').click()
  await expect(page.getByText('A circle.')).toBeVisible()
  expect(requests[0]).toMatchObject({ provider: 'grok', model: 'grok-4.3', mode: 'chat' })
  expect(requests[0].messages[0].images[0]).toMatch(/^data:image\/png;base64,/)
  await page.reload()
  await expect(page.locator('.user-msg .thumbnail img')).toBeVisible()
  await input.fill('What color is it?')
  await input.press('Enter')
  await expect(page.getByText('A circle.')).toHaveCount(2)
  expect(requests[1].messages[0].images).toEqual(requests[0].messages[0].images)
  await addKey(page, 'OpenAI', 'mock-only-example-0987')
  await button(page, /Choose model/).click()
  await button(page, 'GPT-5.4 mini').click()
  await input.fill('Summarize the conversation')
  await input.press('Enter')
  await expect(page.getByText('A circle.')).toHaveCount(3)
  expect(JSON.stringify(requests[2])).not.toContain('data:image/')
})

test('Grok 4.3 routes image prompts to Imagine, keeps chat model, and saves results', async ({
  page,
}) => {
  const requests = await observeRequests(page)
  await addKey(page, 'xAI · Grok')
  const input = page.getByRole('textbox', { name: 'Message' })
  await input.fill('Generate an image of a blue whale')
  await expect(button(page, 'Switch back to chat')).toContainText('Grok Imagine')
  await input.press('Enter')
  await expect(page.locator('.assistant .picture img')).toBeVisible()
  expect(requests[0]).toMatchObject({ provider: 'grok', model: 'grok-imagine-image', mode: 'image' })
  await expect(button(page, 'Choose model, Grok 4.3')).toBeVisible()
  await expect(button(page, 'Create image')).toBeVisible()
  await input.fill('How do image generators work?')
  await input.press('Enter')
  await expect(page.getByText('A circle.')).toBeVisible()
  expect(requests[1].mode).toBe('chat')
  await input.fill('Draw a fox')
  await button(page, 'Switch back to chat').click()
  await input.press('Enter')
  await expect(page.getByText('A circle.')).toHaveCount(2)
  expect(requests[2].allowImageTool).toBe(false)
  await input.fill('Can you create an image of a fox?')
  await input.press('Enter')
  await expect(page.locator('.assistant .picture img')).toHaveCount(2)
  await button(page, 'Image library').click()
  await expect(page.locator('.gallery .picture img')).toHaveCount(2)
})
test('pasted references can be edited from chat and image mode on a narrow screen', async ({ page }) => {
  const requests = await observeRequests(page)
  await page.setViewportSize({ width: 360, height: 740 })
  await addKey(page, 'xAI · Grok')
  const input = page.getByRole('textbox', { name: 'Message' })
  await pasteImage(page)
  await input.fill('Turn this into a watercolor')
  await button(page, 'Generate image').click()
  await expect(page.locator('.assistant .picture img')).toBeVisible()
  expect(requests[0].mode).toBe('image')
  expect(requests[0].messages[0].images).toHaveLength(1)
  await button(page, 'Create image').click()
  await pasteImage(page)
  await input.fill('Different colors')
  await button(page, 'Generate image').click()
  await expect(page.locator('.assistant .picture img')).toHaveCount(2)
  expect(requests[1].messages).toHaveLength(1)
  expect(requests[1].messages[0].images).toHaveLength(1)
  expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBeTruthy()
})

test('a contextual image tool proposal waits for review, then uses the same provider key', async ({
  page,
}) => {
  const requests: any[] = []
  await page.route('**/api/generate', async (r) => {
    const body = r.request().postDataJSON()
    requests.push(body)
    if (body.mode === 'image') await r.fulfill({ contentType: 'image/png', body: png })
    else
      await r.fulfill({
        contentType: 'application/x-ndjson',
        body: '{"imagePrompt":"A landscape with five blue pines"}\n{"done":true}\n',
      })
  })
  await addKey(page, 'xAI · Grok')
  const input = page.getByRole('textbox', { name: 'Message' })
  await input.fill('Can I see your idea as a poster?')
  await input.press('Enter')
  await expect(button(page, 'Generate with Grok Imagine')).toBeVisible()
  expect(requests).toHaveLength(1)
  expect(requests[0].allowImageTool).toBeTruthy()
  await input.fill('Unsent draft')
  await button(page, 'Generate with Grok Imagine').click()
  await expect(page.locator('.assistant .picture img')).toBeVisible()
  expect(requests[1]).toMatchObject({
    mode: 'image',
    model: 'grok-imagine-image',
    messages: [{ role: 'user', content: 'A landscape with five blue pines' }],
  })
  await expect(input).toHaveValue('Unsent draft')
})
test('multi-image file selection respects limits, permits removal, and keeps the references for a retry', async ({
  page,
}) => {
  const requests: any[] = []
  await page.route('**/api/generate', async (r) => {
    requests.push(r.request().postDataJSON())
    if (requests.length === 1) await r.fulfill({ status: 429, json: { error: 'Retry image.' } })
    else await r.fulfill({ contentType: 'image/png', body: png })
  })
  await addKey(page, 'xAI · Grok')
  const file = { name: 'photo.png', mimeType: 'image/png', buffer: png }
  const upload = page.locator('input[type=file]')
  await upload.setInputFiles(Array(5).fill(file))
  await expect(page.getByText('Attach up to four images at a time.')).toBeVisible()
  await upload.setInputFiles(Array(3).fill(file))
  await expect(page.locator('.composer .thumbnail')).toHaveCount(3)
  await button(page, 'Remove photo.png').first().click()
  await button(page, 'Create image').click()
  await page.getByRole('textbox', { name: 'Message' }).fill('Combine them')
  await button(page, 'Generate image').click()
  await button(page, 'Try again').click()
  await expect(page.locator('.assistant .picture img')).toBeVisible()
  expect(requests[0].messages[0].images).toHaveLength(2)
  expect(requests[1].messages).toEqual(requests[0].messages)
})

async function pasteText(page: Page, text: string) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByRole('textbox', { name: 'Message' }).focus()
  await page.evaluate((value) => navigator.clipboard.writeText(value), text)
  await page.keyboard.press('Control+v')
}

test('pasted direct image links become attachments and the provider only receives bytes', async ({
  page,
}) => {
  const requests = await observeRequests(page)
  await addKey(page, 'xAI · Grok')
  const link = 'https://images.example/photo.JPG?sig=mock-signed-value'
  await page.route('**/api/image-url', async (r) => {
    expect(r.request().postDataJSON().url).toBe(link)
    expect(r.request().headers()['x-provider-key']).toBeUndefined()
    await r.fulfill({ contentType: 'image/png', body: png })
  })
  await pasteText(page, 'Describe these colors ' + link)
  await expect(button(page, 'Preview Image from images.example')).toBeVisible()
  const input = page.getByRole('textbox', { name: 'Message' })
  await expect(input).toHaveValue('Describe these colors')
  await input.press('Enter')
  await expect(page.getByText('A circle.')).toBeVisible()
  expect(requests[0].messages[0].images[0]).toMatch(/^data:image\/png;base64,/)
  expect(JSON.stringify(requests[0])).not.toContain('mock-signed-value')
  await page.reload()
  await expect(page.locator('.user-msg .thumbnail img')).toBeVisible()
})

test('extensionless URLs stay as text until selected and can be used as an edit reference', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 760 })
  const requests = await observeRequests(page)
  await addKey(page, 'xAI · Grok')
  let loads = 0
  await page.route('**/api/image-url', async (r) => {
    loads++
    await r.fulfill({ contentType: 'image/png', body: png })
  })
  await pasteText(page, 'https://images.example/abc')
  await expect(button(page, /Attach as image/)).toBeVisible()
  expect(loads).toBe(0)
  await button(page, /Attach as image/).click()
  await expect(page.locator('.composer .thumbnail')).toBeVisible()
  await page.getByRole('textbox', { name: 'Message' }).fill('Turn this into a painting')
  await button(page, 'Generate image').click()
  await expect(page.locator('.assistant .picture')).toBeVisible()
  expect(requests[0]).toMatchObject({
    mode: 'image',
    provider: 'grok',
    messages: [{ content: 'Turn this into a painting' }],
  })
  expect(requests[0].messages[0].images).toHaveLength(1)
  expect(loads).toBe(1)
})

test('failed image imports hold the prompt for review and can retry from the URL tool', async ({
  page,
}) => {
  let loads = 0
  await page.route('**/api/image-url', async (r) => {
    loads++
    if (loads === 1) return r.fulfill({ status: 415, json: { error: 'Image unavailable.' } })
    await r.fulfill({ contentType: 'image/png', body: png })
  })
  const input = page.getByRole('textbox', { name: 'Message' })
  await input.fill('Keep this question')
  await button(page, 'Tools').click()
  await button(page, 'Image from URL').click()
  await page.getByLabel('Image URL', { exact: true }).fill('https://images.example/item')
  await button(page, 'Attach image').click()
  await expect(page.getByText('Image unavailable.')).toBeVisible()
  await expect(button(page, 'Send message')).toBeDisabled()
  await button(page, 'Retry').click()
  await expect(page.locator('.composer .thumbnail')).toBeVisible()
  await expect(input).toHaveValue('Keep this question')
  await button(page, 'Remove Image from images.example').click()
  await expect(page.locator('.composer .thumbnail')).toHaveCount(0)
})

test('new chat clears a failed import and ordinary links can be sent as text', async ({ page }) => {
  const requests = await observeRequests(page)
  await addKey(page, 'OpenAI')
  let loads = 0
  await page.route('**/api/image-url', async (r) => {
    loads++
    await r.fulfill({ status: 422, json: { error: 'Cannot fetch this picture.' } })
  })
  await pasteText(page, 'https://images.example/broken.jpg')
  await expect(page.getByText('Cannot fetch this picture.')).toBeVisible()
  await button(page, /^New chat/)
    .first()
    .click()
  await expect(page.getByText('Cannot fetch this picture.')).toHaveCount(0)
  await expect(button(page, 'Send message')).toBeEnabled()
  const text = 'Summarize https://example.org/article'
  await pasteText(page, text)
  await button(page, 'Keep link as text').click()
  await button(page, 'Send message').click()
  await expect(page.getByText('A circle.')).toBeVisible()
  expect(requests[0].messages[0]).toEqual({ role: 'user', content: text })
  expect(loads).toBe(1)
})

test('a newly configured OpenAI key takes priority over a remembered browser key', async ({ page }) => {
  await addKey(page)
  await page.route('**/api/workspace**', (r) =>
    r.fulfill({ json: { cloud: false, providers: ['openai', 'grok'] } }),
  )
  const seen: any[] = []
  await page.route('**/api/generate', async (r) => {
    const body = r.request().postDataJSON()
    seen.push({ body, header: r.request().headers()['x-provider-key'] })
    if (body.action === 'checkOpenAI') await r.fulfill({ json: { ok: true } })
    else
      await r.fulfill({ contentType: 'application/x-ndjson', body: '{"text":"Hello"}\n{"done":true}\n' })
  })
  await page.reload()
  await button(page, 'API keys').first().click()
  await page.getByText('OpenAI', { exact: true }).click()
  await expect(page.getByText('Using the Vercel key.')).toBeVisible()
  await button(page, 'Check Vercel key').click()
  await expect(page.getByText(/OpenAI accepted/)).toBeVisible()
  expect(seen[0]).toEqual({ body: { action: 'checkOpenAI' }, header: undefined })
  await button(page, 'Close').click()
  const input = page.getByRole('textbox', { name: 'Message' })
  await input.fill('First question')
  await input.press('Enter')
  await expect(page.getByText('Hello', { exact: true })).toBeVisible()
  expect(seen[1].header).toBeUndefined()
  expect(seen[1].body).toMatchObject({ keySource: 'server', provider: 'openai' })
  await button(page, 'API keys').first().click()
  await page.getByText('OpenAI', { exact: true }).click()
  await button(page, 'Use saved browser key').click()
  await button(page, 'Close').click()
  await input.fill('Next question')
  await input.press('Enter')
  await expect(page.getByText('Hello', { exact: true })).toHaveCount(2)
  expect(seen[2].header).toBe(key)
  expect(seen[2].body.keySource).toBe('browser')
})

test('image generation uses the conversation, edits the latest image after reload and starts clean on a new subject', async ({
  page,
}) => {
  const requests = await observeRequests(page)
  await addKey(page, 'xAI · Grok')
  const input = page.getByRole('textbox', { name: 'Message' })
  await input.fill('Our mascot is a teal otter wearing a red cap')
  await input.press('Enter')
  await expect(page.getByText('A circle.')).toBeVisible()
  await input.fill('Now generate the image based on the description above')
  await expect(page.getByText('Using recent chat')).toBeVisible()
  await input.press('Enter')
  const art = page.locator('.assistant .picture img')
  await expect(art).toHaveCount(1)
  expect(requests[1].messages[0].content).toContain('teal otter')
  expect(requests[1].messages[0].content).toContain('A circle.')
  await page.reload()
  await expect(art).toHaveCount(1)
  await input.fill('Make it blue')
  await expect(page.getByText('Using previous image')).toBeVisible()
  await input.press('Enter')
  await expect(art).toHaveCount(2)
  expect(requests[2].mode).toBe('image')
  expect(requests[2].messages[0].images).toEqual(['data:image/png;base64,' + png.toString('base64')])
  expect(requests[2].messages[0].content).toContain('Make it blue')
  await input.fill('Draw a fox')
  await expect(page.getByText('Using previous image')).toHaveCount(0)
  await input.press('Enter')
  await expect(art).toHaveCount(3)
  expect(requests[3].messages).toEqual([{ role: 'user', content: 'Draw a fox' }])
  await input.fill('/image the same pose, watercolor')
  await button(page, 'Start without previous context').click()
  await input.press('Enter')
  await expect(art).toHaveCount(4)
  expect(requests[4].messages).toEqual([{ role: 'user', content: 'the same pose, watercolor' }])
})

test('no paid request for missing subject, and attachments survive a follow-up', async ({ page }) => {
  const requests = await observeRequests(page)
  await addKey(page, 'OpenAI')
  const input = page.getByRole('textbox', { name: 'Message' })
  await input.fill('Generate an image of it')
  await input.press('Enter')
  await expect(page.getByText(/Describe what to draw/)).toBeVisible()
  expect(requests).toHaveLength(0)
  await pasteImage(page)
  await input.fill('What is in the picture?')
  await input.press('Enter')
  await expect(page.getByText('A circle.')).toBeVisible()
  await input.fill('Remove the background')
  await expect(page.getByText('Using previous image')).toBeVisible()
  await input.press('Enter')
  await expect(page.locator('.assistant .picture img')).toBeVisible()
  expect(requests[1].messages[0].images).toEqual(requests[0].messages[0].images)
  expect(requests[1].provider).toBe('openai')
})

test('memory command requires confirmation, works without a key and stays separate from chat and images', async ({
  page,
}) => {
  const sent = await observeRequests(page)
  const input = page.getByRole('textbox', { name: 'Message' })
  const detail = 'I prefer short answers.'
  await input.fill('/remember ' + detail)
  await input.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Memory' })
  await expect(dialog.getByLabel('About Me')).toHaveValue(detail)
  await button(page, 'Close').click()
  await expect(input).toHaveValue('/remember ' + detail)
  await input.fill('Please remember that ' + detail)
  await input.press('Enter')
  await button(page, 'Save').click()
  await expect(dialog).toHaveCount(0)
  await expect(input).toHaveValue('')
  expect(sent.length).toBe(0)
  await input.fill('/remember I use metric units.')
  await input.press('Enter')
  await expect(dialog.getByLabel('About Me')).toHaveValue(detail + '\n\nI use metric units.')
  await button(page, 'Save').click()
  await expect(dialog).toHaveCount(0)
  expect(sent.length).toBe(0)
  await addKey(page, 'OpenAI')
  await page.reload()
  await expect(button(page, 'Memory on')).toBeVisible()
  await input.fill('Can you recommend a movie?')
  await input.press('Enter')
  await expect(page.getByText('A circle.')).toBeVisible()
  expect(sent[0].messages[0].content).toContain(detail + '\n\nI use metric units.')
  expect(sent[0].messages[0].role).toBe('user')
  await expect(page.getByText(detail, { exact: false })).toHaveCount(0)
  await button(page, /New chat/)
    .first()
    .click()
  await input.fill('Give me a fun fact')
  await input.press('Enter')
  await expect(page.getByText('A circle.')).toBeVisible()
  expect(sent[1].messages[0].content).toContain(detail)
  await input.fill('Draw a giraffe')
  await input.press('Enter')
  await expect(page.locator('.assistant .picture img')).toBeVisible()
  expect(sent[2].mode).toBe('image')
  expect(JSON.stringify(sent[2])).not.toContain(detail)
})

test('mobile memory supports multiline profiles, limits, cancel, and clearing on save', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 })
  const dialog = page.getByRole('dialog', { name: 'Memory' })
  const field = dialog.getByLabel('About Me')
  const save = button(page, 'Save')
  const open = async () => {
    await button(page, 'Open sidebar').click()
    await button(page, 'Memory').click()
    await expect(field).toBeVisible()
  }
  await open()
  await field.fill('First paragraph.')
  await field.press('End')
  await field.press('Enter')
  await field.press('Enter')
  await field.pressSequentially('Second.')
  await expect(field).toHaveValue('First paragraph.\n\nSecond.')
  const full = 'A'.repeat(4999) + '🌿'
  await field.fill(full + 'b')
  await expect(save).toBeDisabled()
  await expect(dialog.getByRole('alert')).toContainText('5,000')
  await expect(field).toHaveValue(full + 'b')
  await field.fill(full)
  await expect(dialog.getByText('5,000 / 5,000')).toBeVisible()
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await save.click()
  await expect(dialog).not.toBeVisible()
  await page.reload()
  await open()
  await expect(field).toHaveValue(full)
  await button(page, 'Clear').click()
  await button(page, 'Cancel').click()
  await open()
  await expect(field).toHaveValue(full)
  await button(page, 'Clear').click()
  await save.click()
  await expect(dialog).not.toBeVisible()
  await page.reload()
  await open()
  await expect(field).toHaveValue('')
})
