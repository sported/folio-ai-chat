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
  await page
    .locator('input[type=file]')
    .setInputFiles({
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
