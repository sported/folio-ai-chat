import { test, expect } from '@playwright/test'

test('the site and APIs reject signed-out requests even after a successful page load', async ({
  page,
}) => {
  await page.goto('/')
  const paths = ['/', '/index.html', '/folio.svg', '/api/generate', '/api/image-url', '/api/workspace']
  for (const path of paths) {
    // Bypass the browser's automatic reuse of the login on same-origin requests.
    const result = await page.evaluate(async (path) => {
      const res = await fetch(path, {
        credentials: 'omit',
        method: path.startsWith('/api/') ? 'POST' : 'GET',
      })
      return {
        status: res.status,
        challenge: res.headers.get('www-authenticate'),
        cache: res.headers.get('cache-control'),
      }
    }, path)
    expect(result.status, path).toBe(401)
    expect(result.challenge).toContain('Basic realm="Folio"')
    expect(result.cache).toContain('no-store')
  }
})

test('after browser login, same-origin requests reach both API handlers', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'How can I help you?' })).toBeVisible()
  const statuses = await page.evaluate(async () =>
    Promise.all(
      ['/api/generate', '/api/image-url'].map(async (path) => {
        const res = await fetch(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-provider-key': 'mock-key' },
          body: '{}',
        })
        return [res.status, res.headers.has('www-authenticate')]
      }),
    ),
  )
  expect(statuses).toEqual([
    [400, false],
    [400, false],
  ])
})
