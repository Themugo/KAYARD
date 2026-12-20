// jest.config.js
export default {
  testEnvironment: "node",
  setupFiles: ["<rootDir>/tests/setup/finalSchemaView.js"],
  preset: null,
  transform: {},
  testMatch: ["**/tests/**/*.test.js"],
  testTimeout: 60000,
  forceExit: true,
  detectOpenHandles: true,
  verbose: false,
  maxWorkers: 1,
  modulePathIgnorePatterns: ["node_modules"],
  // Run by vitest (npm run test:vitest) or node:test (npm run test:node) instead.
  testPathIgnorePatterns: [
    "/node_modules/",
    "tests/csrfAvailability\\.test\\.js$",
    "tests/productionRuntimeCorrections\\.test\\.js$",
    "tests/responseHooks\\.test\\.js$",
    "tests/sessionStoreAvailability\\.test\\.js$",
    "tests/socketRuntimeSafety\\.test\\.js$",
    "tests/response-lifecycle\\.test\\.js$",
    "tests/regression/healthRouteComposition\\.test\\.js$",
    "tests/auction/reawardAtomicity\\.test\\.js$",
    "tests/auction/financialReawardIntegrity\\.test\\.js$",
    "tests/heroPresentationValidation\\.test\\.js$",
    "tests/dealerDashboardSummary\\.test\\.js$",
    "tests/dealerInventoryQuery\\.test\\.js$",
    // node:test file (opt-in, needs a disposable database): run with `npm run test:chat-integrity`.
    "tests/integration/chat-message-integrity\\.integration\\.test\\.js$",
    // node:test file (opt-in, needs a disposable local PostgreSQL + PostgREST): `npm run test:soft-delete-integrity`.
    "tests/integration/soft-delete-integrity\\.integration\\.test\\.js$",
    // node:test file (opt-in, needs a local Redis): `npm run test:cache-invalidation`.
    "tests/integration/cache-invalidation\\.integration\\.test\\.js$",
    // node:test files (`npm run test:node`): they import `node:test`, which Jest cannot resolve.
    "tests/node/",
  ],
  // Coverage instrumentation is not reliable with this native ESM/Jest setup.
  // Keep it opt-in via test:coverage instead of making npm test fail on bogus 0% data.
  collectCoverage: false,
  collectCoverageFrom: [
    "utils/**/*.js",
    "middleware/**/*.js",
    "services/**/*.js",
    "controllers/**/*.js",
    "models/**/*.js",
    "!**/node_modules/**",
    "!**/tests/**",
    "!**/migrations/**",
    "!**/seed.js",
    "!**/server.js",
  ],
  coverageDirectory: "coverage",
  coverageReporters: ["text", "lcov", "html", "json-summary"],
};
