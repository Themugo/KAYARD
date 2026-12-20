import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E Test Configuration for KAYARD
 *
 * This configuration covers all critical business workflows:
 * - Dealer onboarding
 * - Vehicle listing
 * - Buyer inquiry
 * - Chat
 * - Auction bidding
 * - Escrow creation
 * - M-Pesa payment
 * - Escrow release
 * - Reviews
 * - Disputes
 */
export default defineConfig({
  testDir: './tests',

  // The 10 legacy spec suites (dealer-onboarding, vehicle-listing,
  // buyer-inquiry, chat, auction-bidding, escrow-*, mpesa-payment,
  // reviews, disputes) target the router-based pages and require a live
  // backend with a provisioned database. The canonical onboarding/auth suite
  // is executable with mocked provider responses and remains enabled by default;
  // the older marketplace suites are opt-in until their live fixtures are
  // provisioned. Set E2E_WITH_BACKEND=1 to run everything once a staging
  // backend exists.
  grep: process.env.E2E_WITH_BACKEND ? undefined : process.env.E2E_RELEASE ? /canonical onboarding|Workflow certification|KAYARD marketplace controls|KAYARD Phase 5/ : /canonical onboarding|Workflow certification|KAYARD marketplace controls/,

  // Run tests in files in parallel
  fullyParallel: true,

  // Fail the build on CI if you accidentally left test.only in the source code
  forbidOnly: !!process.env.CI,

  // Retry on CI only
  retries: process.env.CI ? 2 : 0,

  // Opt out of parallel tests on CI
  workers: process.env.CI ? 1 : undefined,

  // Reporter to use
  reporter: [
    ['html'],
    ['list'],
    ['junit', { outputFile: './test-results/junit.xml' }],
  ],

  // Shared settings for all tests
  use: {
    // Base URL to use in actions like `await page.goto('/')`
    baseURL: process.env.BASE_URL || 'http://localhost:3000',

    // Collect trace when retrying the failed test
    trace: 'on-first-retry',

    // Record video on failure
    video: 'retain-on-failure',

    // Take screenshot on failure
    screenshot: 'only-on-failure',

    // Global timeout for each test
    actionTimeout: 10000,

    // Navigation timeout
    navigationTimeout: 30000,
  },

  // Configure projects for major browsers
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },

    // Test against mobile viewports
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
    },
    {
      name: 'Mobile Safari',
      use: { ...devices['iPhone 12'] },
    },

    // Test against branded browsers
    // {
    //   name: 'Microsoft Edge',
    //   use: { channel: 'msedge' },
    // },
    // {
    //   name: 'Google Chrome',
    //   use: { channel: 'chrome' },
    // },
  ],

  // Run the frontend dev server (from the repo root, where the dev
  // script lives) before starting the tests. The dev server proxies
  // /api to a backend on VITE_DEV_API_TARGET (default localhost:5000).
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: 'npm run dev',
        cwd: '..',
        url: 'http://localhost:3000',
        reuseExistingServer: !process.env.CI,
        timeout: 120000,
      },
});
