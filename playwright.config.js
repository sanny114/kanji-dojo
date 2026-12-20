import {defineConfig, devices} from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  timeout: 120_000,
  use: {baseURL: 'http://localhost:4173'},
  webServer: {command: 'node tests/serve.mjs', port: 4173, reuseExistingServer: true},
  projects: [{name: 'chromium', use: {...devices['Desktop Chrome']}}],
});
