/**
 * End-to-end tests of the built site (pnpm build first), in Chromium and Firefox:
 *
 *   pnpm e2e                       # both browsers
 *   pnpm e2e --project=chromium    # one browser
 *   pnpm e2e:report                # open the HTML report of the last run
 *
 * The browsers come with Playwright's Docker image, which CI and the dev container use.
 * Tests tagged @audio-clock need sound to move on in real time; headless Firefox has no
 * running audio clock on machines without a sound device (CI, containers), so they run in
 * Chromium only.
 */
import { defineConfig, devices } from '@playwright/test';

const port = 4174;
const ci = !!process.env.CI;

export default defineConfig({
  testDir: 'tests',
  outputDir: '../../test-results/e2e',
  // Each test gets its own browser context, so files and tests run side by side.
  fullyParallel: true,
  forbidOnly: ci,
  // One retry in CI, so a slow runner does not fail a run; a retried test shows as flaky.
  retries: ci ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: ci
    ? [['list'], ['html', { open: 'never', outputFolder: '../../playwright-report' }], ['github']]
    : [['list'], ['html', { open: 'never', outputFolder: '../../playwright-report' }]],
  use: {
    baseURL: `http://127.0.0.1:${port}/`,
    locale: 'en-US',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 15_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } },
    },
    {
      name: 'firefox',
      grepInvert: /@audio-clock/,
      use: {
        ...devices['Desktop Firefox'],
        viewport: { width: 1440, height: 900 },
        launchOptions: { firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0 } },
      },
    },
  ],
  webServer: {
    command: `node ../../scripts/serve-dist.mjs ${port}`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: !ci,
  },
});
