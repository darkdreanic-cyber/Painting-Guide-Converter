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
    // In CI, Google Chrome itself, as installed on the runner: it is what people use, and
    // on that machine Playwright's own Chromium build stops dead when a file handle is
    // read back from IndexedDB (which Chrome does without trouble). Elsewhere,
    // Playwright's full Chromium, not its cut-down headless shell.
    channel: process.env.CI ? 'chrome' : 'chromium',
    viewport: { width: 1300, height: 1000 },
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  outputDir: 'test-results',
});
