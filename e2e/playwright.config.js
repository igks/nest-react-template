import { defineConfig, devices } from '@playwright/test';

const port = process.env.E2E_PORT || '5443';
const baseURL = `https://app.localhost:${port}`;

export default defineConfig({
  outputDir: '../test-results',
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  timeout: 90_000,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node serve.js',
    env: { E2E_PORT: port },
    url: `${baseURL}/api/health/ready`,
    ignoreHTTPSErrors: true,
    timeout: 120_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
});
