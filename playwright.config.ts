import { defineConfig, devices } from '@playwright/test'

const port = process.env.PLAYWRIGHT_PORT || '5173'
const production = process.env.PLAYWRIGHT_PRODUCTION === '1'

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure', channel: 'chromium' },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1100 } },
    },
    { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
  ],
  webServer: {
    command: production ? 'npm run start' : 'npm run dev',
    env: {
      PORT: port,
      ...(production
        ? { SITE_URL: 'https://rokai.example', BACKEND_URL: 'http://127.0.0.1:9' }
        : {}),
    },
    url: `http://127.0.0.1:${port}/robots.txt`,
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
})
