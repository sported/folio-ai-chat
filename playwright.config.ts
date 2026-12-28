import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'

const baseURL = process.env.TEST_BASE || 'http://localhost:3000'
// A private password for this test run. Only send a real site's credentials
// when both the destination and a separate test password are supplied.
const password = process.env.TEST_BASE
  ? process.env.FOLIO_TEST_PASSWORD
  : (process.env.FOLIO_PASSWORD ??= randomBytes(24).toString('base64url'))

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  timeout: 20000,
  workers: 2,
  webServer: process.env.TEST_BASE
    ? undefined
    : {
        command: 'npm run dev -- --port 3000 --strictPort',
        port: 3000,
        gracefulShutdown: { signal: 'SIGTERM', timeout: 3000 },
      },
  use: {
    baseURL,
    httpCredentials: password
      ? { username: 'folio', password, origin: new URL(baseURL).origin }
      : undefined,
    launchOptions: { executablePath: existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined },
  },
})
