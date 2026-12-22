import { defineConfig, devices } from '@playwright/test'

const PORT = 4311
const BASE_URL = `http://localhost:${PORT}/agenda-zap/`

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chrome',
      // No CI usa o Chromium do Playwright. Localmente, um navegador já instalado:
      // Google Chrome por padrão, ou outro canal via PW_CHANNEL (ex.: msedge).
      use: {
        ...devices['Desktop Chrome'],
        ...(process.env.CI ? {} : { channel: process.env.PW_CHANNEL ?? 'chrome' }),
      },
    },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
