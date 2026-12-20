import { defineConfig, devices } from '@playwright/test';

// Las pruebas corren contra el backend local (Express sirve API + frontend).
// Si ya tienes `npm run dev` / `npm start` en KDA_back, se reutiliza.
// Credenciales de admin (opcionales; sin ellas se omiten las pruebas de admin):
//   $env:QA_ADMIN_EMAIL="..." ; $env:QA_ADMIN_PASSWORD="..."
const BASE_URL = process.env.QA_BASE_URL ?? 'http://localhost:3000';

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm --prefix ../KDA_back start',
    url: `${BASE_URL}/api/v1/health`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: 'api', testMatch: /api-.*\.spec\.ts/ },
    { name: 'desktop', testMatch: /ui-.*\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    { name: 'movil', testMatch: /ui-.*\.spec\.ts/, use: { ...devices['Pixel 7'] } },
  ],
});
