// Screenshots for docs/screenshots/ (and for eyeballing layouts). Run with the rest of e2e.
import path from "node:path";
import { expect, FIXTURES, SHOTS, tabIdOf, test, waitForResult } from "./fixtures";

test("chip, gate, side panel (rules mode) and settings", async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.goto(`${FIXTURES}/signup-checkbox.html`);
  const chip = page.getByTestId("fineprint-chip");
  await expect(chip).toHaveAttribute("data-state", "high", { timeout: 5000 });
  await chip.locator(".main").click();
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(SHOTS, "chip.png") });

  await page.locator("#agree").click();
  await expect(page.getByTestId("fineprint-gate")).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS, "gate.png") });

  await waitForResult(serviceWorker, "signup-checkbox");
  const tabId = await tabIdOf(serviceWorker, "signup-checkbox");
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 400, height: 1400 });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?tab=${tabId}`);
  await expect(panel.getByTestId("report")).toHaveAttribute("data-status", "done");
  await panel.screenshot({ path: path.join(SHOTS, "sidepanel-rules.png"), fullPage: true });
  // Opened quote and filter state.
  await panel.getByText("Long run, what to do and the actual wording").first().click();
  await panel.getByRole("button", { name: /^Serious/ }).click();
  await panel.screenshot({ path: path.join(SHOTS, "sidepanel-rules-filtered.png") });

  const options = await context.newPage();
  await options.setViewportSize({ width: 1000, height: 1600 });
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await expect(options.getByTestId("options")).toBeVisible();
  await options.screenshot({ path: path.join(SHOTS, "settings.png"), fullPage: true });
});
