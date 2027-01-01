import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testMatch: 'routes.spec.ts',
  timeout: 300_000,
  fullyParallel: true,
  workers: 4,
  use: { ...devices['Pixel 7'], baseURL: 'http://localhost:5186', locale: 'zh-CN' },
});
