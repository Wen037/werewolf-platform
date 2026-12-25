import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  // Many tests play through a night, and the pause before daybreak alone takes 10 seconds.
  timeout: 60_000,
  use: { ...devices['Pixel 7'], baseURL: 'http://localhost:5174', locale: 'zh-CN' },
  webServer: {
    command: 'npm run dev -- --port 5174 --strictPort',
    url: 'http://localhost:5174',
    reuseExistingServer: !process.env.CI,
  },
});
