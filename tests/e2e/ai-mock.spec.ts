// AI mode against the mock LLM (never a real key). Spec §10: mode "ai", the mock
// summary is shown, and the paraphrased mock quote shows "Quote unverified".
import path from "node:path";
import { PARAPHRASED_QUOTE } from "../mock-llm/server";
import {
  expect,
  FIXTURES,
  MOCK_LLM,
  mockRequests,
  SHOTS,
  tabIdOf,
  tabState,
  test,
  useMockAi,
} from "./fixtures";

test("AI review with the mock: summary, verified and unverified quotes, no cookies", async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  await useMockAi(serviceWorker);
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/signup-checkbox.html`);

  await expect
    .poll(async () => (await tabState(serviceWorker, "signup-checkbox"))?.result?.mode, {
      timeout: 15_000,
    })
    .toBe("ai");
  const result = (await tabState(serviceWorker, "signup-checkbox"))?.result;
  expect(result?.status).toBe("done");
  expect(result?.summary).toMatch(/^Mock summary/);
  const ai = result?.flags.filter((f) => f.source === "ai") ?? [];
  expect(ai.find((f) => f.title === "Disputes go to private arbitration")?.verified).toBe(true);
  expect(ai.find((f) => f.title === "Shares your details with partners")?.verified).toBe(false);
  // The AI can raise the score but the offline check sets the floor.
  expect(result?.verdict).toBe("high");

  const reqs = await mockRequests();
  expect(reqs.some((r) => r.kind === "map")).toBe(true);
  expect(reqs.some((r) => r.kind === "reduce")).toBe(true);
  expect(reqs.every((r) => r.cookie === null && r.auth === null)).toBe(true);

  const tabId = await tabIdOf(serviceWorker, "signup-checkbox");
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 400, height: 1100 });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?tab=${tabId}`);
  await expect(panel.getByTestId("report")).toHaveAttribute("data-mode", "ai");
  await expect(panel.getByTestId("summary")).toContainText("Mock summary");
  await panel.screenshot({ path: path.join(SHOTS, "sidepanel-ai.png") });
  const unverified = panel
    .getByTestId("flag-card")
    .filter({ hasText: "Shares your details with partners" });
  await expect(unverified.getByText("Quote unverified")).toBeVisible();
  await unverified.getByText(/actual wording/).click();
  await expect(unverified.getByText(PARAPHRASED_QUOTE)).toBeVisible();
  await expect(panel.getByText("Opt out of arbitration by email within 30 days")).toBeVisible();
  // A text fragment for wording that isn't in the page would land nowhere.
  await expect(unverified.getByText("Show it in the document")).toHaveCount(0);
  await unverified.screenshot({ path: path.join(SHOTS, "flag-unverified.png") });
});

test("a bad JSON reply is retried once and the review still completes", async ({
  context,
  serviceWorker,
}) => {
  await useMockAi(serviceWorker);
  await fetch(`${MOCK_LLM}/__mode?map=badjson`);
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/signup-checkbox.html`);
  await expect
    .poll(async () => (await tabState(serviceWorker, "signup-checkbox"))?.result?.mode, {
      timeout: 15_000,
    })
    .toBe("ai");
  const maps = (await mockRequests()).filter((r) => r.kind === "map");
  expect(maps.length).toBeGreaterThanOrEqual(2);
});

test("Test connection on the settings page talks to the mock", async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  await useMockAi(serviceWorker);
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole("button", { name: "Test connection" }).click();
  await expect(options.getByTestId("test-result")).toContainText("Connected");
  expect((await mockRequests()).map((r) => r.kind)).toContain("test");
});

test("an unreachable AI falls back to the offline check with a plain warning", async ({
  context,
  serviceWorker,
}) => {
  await useMockAi(serviceWorker, { baseUrl: "http://localhost:1/v1" });
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/signup-checkbox.html`);
  await expect
    .poll(async () => (await tabState(serviceWorker, "signup-checkbox"))?.result?.status, {
      timeout: 15_000,
    })
    .toBe("done");
  const r = (await tabState(serviceWorker, "signup-checkbox"))?.result as unknown as {
    mode: string;
    warnings: string[];
  };
  expect(r.mode).toBe("rules");
  expect(r.warnings.join(" ")).toMatch(/AI review failed: Couldn't reach .*base URL\. Showing/);
});
