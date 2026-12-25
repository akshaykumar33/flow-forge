import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  // Every test opens its own page, so tests within a file can share the workers too.
  fullyParallel: true,
  use: { baseURL: 'http://localhost:4173', viewport: { width: 1440, height: 900 } },
  webServer: {
    command: 'node e2e/serve.mjs',
    url: 'http://localhost:4173',
    // Never test whatever happens to be on the port; a stale build would pass or fail wrongly.
    reuseExistingServer: false,
  },
});
