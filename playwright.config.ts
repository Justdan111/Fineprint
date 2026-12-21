import { defineConfig } from "@playwright/test";

export const FIXTURE_PORT = 4317;
export const MOCK_LLM_PORT = 4318;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 45_000,
  expect: { timeout: 8_000 },
  // One persistent browser profile per test file; extension state is per profile.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: { trace: "retain-on-failure" },
  webServer: [
    {
      command: `pnpm exec tsx tests/fixtures/server.ts ${FIXTURE_PORT}`,
      port: FIXTURE_PORT,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `pnpm exec tsx tests/mock-llm/server.ts ${MOCK_LLM_PORT}`,
      port: MOCK_LLM_PORT,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
