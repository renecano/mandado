import { defineConfig, devices } from '@playwright/test';

/** Recorrido de la app web compilada, con su servidor y un Postgres vacío (DATABASE_URL). */
export default defineConfig({
  testDir: 'e2e',
  outputDir: '../test-results',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  use: {
    actionTimeout: 10_000,
    ...devices['iPhone 13'],
    defaultBrowserType: 'chromium',
    baseURL: 'http://localhost:4174',
    locale: 'es-MX',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.CHROME_PATH },
  },
  webServer: {
    command: 'npm run pwa:serve',
    cwd: '..',
    url: 'http://localhost:4174',
  },
});
