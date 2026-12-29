import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
// @ts-expect-error Test-only implementation of the private Blob operations.
import { memoryWorkspace } from './blob-memory.mjs'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

function privateWorkspace() {
  const { handler, files } = memoryWorkspace()
  const password = (process.env.FOLIO_PASSWORD ??= randomUUID())
  const authorization = 'Basic ' + Buffer.from('folio:' + password).toString('base64')
  async function connect(page: Page) {
    await page.route('**/api/workspace**', async (route) => {
      const req = route.request()
      const res: Response = await handler(
        new Request(req.url(), {
          method: req.method(),
          headers: { authorization, 'content-type': req.headers()['content-type'] ?? '' },
          body: req.postData(),
        }),
      )
      if (req.method() === 'GET' && !req.url().includes('?')) {
        await route.fulfill({ json: { ...(await res.json()), providers: ['grok'] } })
      } else {
        await route.fulfill({
          status: res.status,
          headers: Object.fromEntries(res.headers),
          body: Buffer.from(await res.arrayBuffer()),
        })
      }
    })
    await page.route('**/api/generate', async (route) => {
      expect(route.request().headers()['x-provider-key']).toBeUndefined()
      const request = route.request().postDataJSON()
      if (request.mode === 'image') await route.fulfill({ body: png, contentType: 'image/png' })
      else {
        expect(request.messages[0].images[0]).toMatch(/^data:image\/png;base64,/)
        await route.fulfill({
          body: '{"text":"I see a dot."}\n{"done":true}\n',
          contentType: 'application/x-ndjson',
        })
      }
    })
  }
  return { connect, files }
}

test('a new browser can read private chats, reuse an attachment, download and delete an image', async ({
  browser,
  page,
}) => {
  const { connect, files } = privateWorkspace()
  await connect(page)
  await page.goto('/')
  await expect(page.getByText('Private cloud')).toBeVisible()
  await expect(page.getByRole('button', { name: /Choose model, Grok 4.3/ })).toBeVisible()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: png })
  await expect(page.locator('.thumbnail')).toBeVisible()
  await page.getByRole('textbox', { name: 'Message' }).fill('What is here?')
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.getByRole('button', { name: 'Edit What is here?' })).toBeAttached()
  const other = await browser.newPage()
  try {
    await connect(other)
    await other.goto('/')
    await other.getByRole('button', { name: 'What is here?', exact: true }).click()
    await expect(other.getByText('I see a dot.')).toBeVisible()
    await expect(other.locator('.thumbnail img')).toHaveJSProperty('naturalWidth', 1)
    const input = other.getByRole('textbox', { name: 'Message' })
    await input.fill('What color?')
    await input.press('Enter')
    await expect(other.getByText('I see a dot.')).toHaveCount(2)
    await expect(other.getByRole('button', { name: 'Send message' })).toBeEnabled()
    await input.fill('Draw a flower')
    await input.press('Enter')
    await expect(other.getByAltText('Draw a flower')).toBeVisible()
    await page.reload()
    await page.getByRole('button', { name: 'Image library' }).click()
    await page.getByAltText('Draw a flower').click()
    const downloaded = page.waitForEvent('download')
    await page.getByText('Download', { exact: true }).click()
    expect((await downloaded).suggestedFilename()).toMatch(/\.png$/)
    await page.getByRole('button', { name: 'Delete image' }).click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.getByText('No images yet')).toBeVisible()
    expect(files.size).toBe(2)
  } finally {
    await other.close()
  }
})

test('import is opt-in, preserves local originals, and skips credentials', async ({ page }) => {
  const { connect, files } = privateWorkspace()
  await connect(page)
  await page.goto('/')
  await expect(page.getByText('Private cloud')).toBeVisible()
  await page.evaluate(async (png) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('folio')
      request.onsuccess = () => resolve(request.result)
    })
    const tx = db.transaction(['chats', 'art'], 'readwrite')
    const id = crypto.randomUUID()
    const model = { id: 'grok-4.3', provider: 'grok', mode: 'chat' }
    const blob = new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: 'image/png' })
    tx.objectStore('chats').put({
      id,
      title: 'Existing conversation',
      model,
      messages: [{ model, role: 'user', content: 'Hello', pictures: [{ name: 'sample.png', blob }] }],
      updated: 1,
    })
    tx.objectStore('art').put({
      id: crypto.randomUUID(),
      chatId: id,
      model,
      blob,
      prompt: 'Original image',
      created: 1,
    })
    await new Promise((resolve) => {
      tx.oncomplete = resolve
    })
    db.close()
  }, png.toString('base64'))
  await page.reload()
  await page.getByRole('button', { name: 'Later' }).click()
  expect(files.size).toBe(0)
  await page.getByRole('button', { name: 'Workspace settings' }).click()
  await page.getByRole('button', { name: 'Import browser history' }).click()
  await page.getByRole('button', { name: 'Import history' }).click()
  await expect(page.getByRole('button', { name: 'Existing conversation', exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Image library' }).click()
  await expect(page.getByAltText('Original image')).toHaveJSProperty('naturalWidth', 1)
  expect(files.size).toBe(3)
})

test('private library image used for a follow-up question and an edit after reloading', async ({
  page,
}) => {
  const { connect } = privateWorkspace()
  await connect(page)
  const requests: any[] = []
  await page.route('**/api/generate', async (route) => {
    const body = route.request().postDataJSON()
    requests.push(body)
    if (body.mode === 'image') await route.fulfill({ body: png, contentType: 'image/png' })
    else
      await route.fulfill({
        body: '{"text":"A tiger."}\n{"done":true}\n',
        contentType: 'application/x-ndjson',
      })
  })
  await page.goto('/')
  const input = page.getByRole('textbox', { name: 'Message' })
  await input.fill('Draw a tiger')
  await input.press('Enter')
  await expect(page.locator('.assistant .picture img')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Send message' })).toBeVisible()
  await page.reload()
  await expect(page.locator('.assistant .picture img')).toHaveJSProperty('naturalWidth', 1)
  await input.fill('What is in the image?')
  await expect(page.getByText('Using previous image')).toBeVisible()
  await input.press('Enter')
  await expect(page.getByText('A tiger.', { exact: true })).toBeVisible()
  expect(requests[1].mode).toBe('chat')
  expect(requests[1].messages.at(-1).images).toEqual(['data:image/png;base64,' + png.toString('base64')])
  await input.fill('Change the background to green')
  await input.press('Enter')
  await expect(page.locator('.assistant .picture img')).toHaveCount(2)
  expect(requests[2].mode).toBe('image')
  expect(requests[2].messages[0].images).toEqual(requests[1].messages.at(-1).images)
})

test('cloud memory follows the login across browsers and honors remote pause, edit and delete on the next turn', async ({
  page,
  browser,
}) => {
  const { connect, files } = privateWorkspace()
  const memory = (p: Page) => p.getByRole('button', { name: 'Memory', exact: true })
  const close = (p: Page) => p.getByRole('button', { name: 'Close', exact: true })
  const editor = (p: Page) => p.getByRole('dialog', { name: 'Memory' })
  const first = 'I am a landscape architect.'
  const revised = 'I design parks in Vancouver.'
  await connect(page)
  await page.goto('/')
  await memory(page).click()
  await editor(page).getByLabel('About Me').fill(first)
  await editor(page).getByRole('button', { name: 'Save' }).click()
  await expect(editor(page)).not.toBeVisible()
  const other = await browser.newPage()
  try {
    await connect(other)
    const sent: any[] = []
    await other.route('**/api/generate', async (route) => {
      sent.push(route.request().postDataJSON())
      await route.fulfill({
        contentType: 'application/x-ndjson',
        body: '{"text":"Noted."}\n{"done":true}\n',
      })
    })
    await other.goto('/')
    await memory(other).click()
    await expect(editor(other).getByLabel('About Me')).toHaveValue(first)
    await close(other).click()
    const input = other.getByRole('textbox', { name: 'Message' })
    const ask = async (question: string) => {
      await input.fill(question)
      await input.press('Enter')
      await expect(other.getByText('Noted.', { exact: true })).toHaveCount(++count)
      await expect(other.getByRole('button', { name: 'Send message' })).toBeVisible()
      return sent.at(-1).messages
    }
    let count = 0
    const a = await ask('Suggest a workshop.')
    expect(a.at(-1).content).toContain(first)
    expect(a.at(-1).content).toContain('Suggest a workshop.')
    await expect(other.getByText(first, { exact: false })).toHaveCount(0)
    await memory(page).click()
    const dialog = editor(page)
    await dialog.getByLabel('About Me').fill(revised)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).not.toBeVisible()
    const b = await ask('What city?')
    expect(b.at(-1).content).toContain(revised)
    expect(JSON.stringify(b)).not.toContain(first)
    await memory(page).click()
    const toggle = dialog.getByRole('switch', { name: 'Enable Memory' })
    await toggle.click()
    await expect(toggle).not.toBeChecked()
    const c = await ask('Suggest a book.')
    expect(JSON.stringify(c)).not.toContain(revised)
    await expect(other.getByRole('button', { name: 'Memory paused' })).toBeVisible()
    await toggle.click()
    await expect(toggle).toBeChecked()
    await dialog.getByRole('button', { name: 'Clear' }).click()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).not.toBeVisible()
    const d = await ask('What do you remember?')
    expect(d.at(-1).content).toBe('What do you remember?')
    for (const entry of files.values()) {
      expect(String(entry.data)).not.toContain(first)
      expect(String(entry.data)).not.toContain(revised)
    }
  } finally {
    await other.close()
  }
})

test('cloud memory converts 20 old entries without truncation, preserving the pause and unsaved text', async ({
  page,
}) => {
  const { connect, files } = privateWorkspace()
  const items = Array.from({ length: 20 }, (_, n) => String(n).padEnd(240, 'x'))
  const legacy = { items, enabled: false, revision: randomUUID() }
  const path = 'folio/v1/workspace.json'
  const data = JSON.stringify({ chats: [], images: [], memory: legacy })
  files.set(path, { data, etag: randomUUID(), contentType: 'application/json' })
  await connect(page)
  await page.goto('/')
  const open = () => page.getByRole('button', { name: 'Memory', exact: true }).click()
  const profile = page.getByLabel('About Me')
  const toggle = page.getByRole('switch', { name: 'Enable Memory' })
  await open()
  const combined = items.join('\n\n')
  await expect(profile).toHaveValue(combined)
  await expect(toggle).not.toBeChecked()
  expect(files.get(path).data).toBe(data)
  const edited = combined + '\n\nNew paragraph.'
  await profile.fill(edited)
  await toggle.click()
  await expect(toggle).toBeChecked()
  expect(JSON.parse(files.get(path).data).memory.text).toBe(combined)
  await expect(profile).toHaveValue(edited)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(profile).not.toBeVisible()
  const next = JSON.parse(files.get(path).data).memory
  expect(next.text).toBe(edited)
  expect(next.items).toBeUndefined()
  await page.reload()
  await open()
  await expect(profile).toHaveValue(edited)
})
