import { defineConfig } from '@playwright/test';

/** Recorrido de la demo web ya compilada: `npm run demo:build && npm run demo:e2e`. */
export default defineConfig({
  testDir: 'demo/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: 'http://localhost:4173',
    locale: 'es-MX',
    viewport: { width: 1300, height: 860 },
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.CHROME_PATH },
  },
  webServer: {
    command: 'npx tsx scripts/serve-demo.ts',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
  },
});
