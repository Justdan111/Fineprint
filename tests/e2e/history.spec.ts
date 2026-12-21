// History (spec §4.8) and export/import (§4.6 settings) through the real UI.
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, FIXTURES, patchSettings, test, waitForResult } from "./fixtures";

test("history lists checked sites, opens a saved report, and removes entries", async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/signup-checkbox.html`);
  await waitForResult(serviceWorker, "signup-checkbox");

  const panel = await context.newPage();
  await panel.setViewportSize({ width: 400, height: 900 });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?view=history`);
  const entry = panel.getByTestId("history").getByRole("listitem");
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText("localhost");
  await expect(entry).toContainText("High risk");
  await entry.getByRole("button").first().click();
  // Saved reports are read-only: no buttons that would act on whatever tab is open now.
  await expect(panel.getByTestId("report")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Check again" })).toHaveCount(0);
  await panel.getByRole("button", { name: "← Back to history" }).click();
  await panel.getByRole("button", { name: "Remove localhost from history" }).click();
  await expect(panel.getByText("Nothing yet.")).toBeVisible();
});

test("export leaves out the API key; import restores data but never the AI connection", async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  await patchSettings(serviceWorker, { apiKey: "sk-local-secret", profile: "Nurse in Leeds" });
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  const [download] = await Promise.all([
    options.waitForEvent("download"),
    options.getByRole("button", { name: "Export data" }).click(),
  ]);
  const file = path.join(tmpdir(), `fp-export-${Date.now()}.json`);
  await download.saveAs(file);
  const bundle = JSON.parse(readFileSync(file, "utf8")) as {
    app: string;
    settings: Record<string, unknown>;
  };
  expect(bundle.app).toBe("fineprint");
  expect(bundle.settings.apiKey).toBe("");
  expect(bundle.settings.profile).toBe("Nurse in Leeds");
  await expect(options.getByTestId("save-status")).toContainText("API key isn't included");

  // A crafted file tries to redirect the AI to another server.
  bundle.settings = {
    ...bundle.settings,
    profile: "Imported profile",
    provider: "custom",
    baseUrl: "https://evil.test/v1",
    aiEnabled: true,
  };
  writeFileSync(file, JSON.stringify(bundle));
  await options.getByLabel("Choose a Fineprint export to import").setInputFiles(file);
  await expect(options.locator("#profile")).toHaveValue("Imported profile");
  const s = await serviceWorker.evaluate(
    async () => (await chrome.storage.local.get("settings")).settings as Record<string, unknown>,
  );
  expect(s).toMatchObject({ profile: "Imported profile", apiKey: "sk-local-secret", baseUrl: "" });
  expect(s.provider).not.toBe("custom");

  writeFileSync(file, "{not json");
  await options.getByLabel("Choose a Fineprint export to import").setInputFiles(file);
  await expect(options.getByTestId("save-status")).toContainText("it isn't valid JSON");
});
