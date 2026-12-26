import { defineConfig } from '@playwright/test';

// The server reads the same variable, for when another project's tests are using the port.
const url = `http://localhost:${process.env.PORT ?? 4173}`;

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  // Every test opens its own page, so tests within a file can share the workers too.
  fullyParallel: true,
  use: { baseURL: url, viewport: { width: 1440, height: 900 } },
  webServer: {
    command: 'node e2e/serve.mjs',
    url,
    // Never test whatever happens to be on the port; a stale build would pass or fail wrongly.
    reuseExistingServer: false,
  },
});
