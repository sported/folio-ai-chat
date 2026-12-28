import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  timeout: 20000,
  workers: 2,
  webServer: process.env.TEST_BASE
    ? undefined
    : { command: 'npm run dev -- --port 3000', url: 'http://localhost:3000', reuseExistingServer: true },
  use: {
    baseURL: process.env.TEST_BASE || 'http://localhost:3000',
    launchOptions: { executablePath: existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined },
  },
})
