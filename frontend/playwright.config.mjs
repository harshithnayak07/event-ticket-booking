import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:4178',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  webServer: {
    reuseExistingServer: !process.env.CI,
    command: 'npm run dev -- --host 127.0.0.1 --port 4178 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4178',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 375, height: 812 }, hasTouch: true } },
  ],
})
