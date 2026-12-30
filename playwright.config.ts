import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests: the built app in a real browser, with Gemini (and Ollama) replaced
 * by stand-ins. `bun run build` first; `bun run test:e2e` builds and runs them.
 */
export default defineConfig({
  testDir: 'e2e',
  // Only *.e2e.ts, so `bun test` (which picks up *.test.ts and *.spec.ts) leaves these alone.
  testMatch: '**/*.e2e.ts',
  globalSetup: './e2e/globalSetup.ts',
  timeout: 120_000,
  expect: { timeout: 30_000 },
  // Each test brings up its own servers on ports set aside for its worker.
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    browserName: 'chromium',
    // The full browser in its headless mode, not the cut-down headless shell: the tests
    // lean on file handles kept in IndexedDB, which the shell does not fully support.
    channel: 'chromium',
    viewport: { width: 1300, height: 1000 },
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  outputDir: 'test-results',
});
