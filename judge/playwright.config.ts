import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  // Many tests play through a night, and the pause before daybreak alone takes 8 seconds.
  timeout: 60_000,
  use: { ...devices['Pixel 7'], baseURL: 'http://localhost:5174', locale: 'zh-CN' },
  webServer: {
    // The reviews need the tables. This database is only on this computer.
    command: 'npx cf d1 migrations apply $D1_ID --local && npm run dev -- --port 5174 --strictPort',
    env: { D1_ID: '00000000-0000-4000-8000-000000000001', BROWSER_TESTS: '1', CF_SEND_TELEMETRY: 'false' },
    url: 'http://localhost:5174',
    reuseExistingServer: !process.env.CI,
  },
});
