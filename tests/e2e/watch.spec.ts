// Alerts (spec §4.7, §10): accept → watched; v2 → change notification, diff, unread badge;
// cosmetic edit → silent; AI diff review; quiet hours; offline; reminders; high-risk.
import path from "node:path";
import type { Page } from "@playwright/test";
import {
  expect,
  FIXTURES,
  hook,
  patchSettings,
  SHOTS,
  tabIdOf,
  test,
  useMockAi,
  waitForResult,
  watched,
  type Worker,
} from "./fixtures";

async function acceptTerms(page: Page, sw: Worker, urlPart: string) {
  await waitForResult(sw, urlPart);
  await page.locator("#agree").click();
  const gate = page.getByTestId("fineprint-gate");
  if (await gate.isVisible().catch(() => false)) await page.getByTestId("fineprint-accept").click();
  await expect.poll(async () => (await watched(sw)).length, { timeout: 8000 }).toBe(1);
}

async function watchStreamly(context: import("@playwright/test").BrowserContext, sw: Worker) {
  await fetch(`${FIXTURES}/__set?watched=v1`);
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/watch-signup.html`);
  await acceptTerms(page, sw, "watch-signup");
  await hook(sw, "clear");
  return page;
}

test.afterEach(async () => {
  await fetch(`${FIXTURES}/__set?watched=v1`);
});

test("accepting watches the terms; a real change notifies, shows a diff and an unread badge", async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  await watchStreamly(context, serviceWorker);
  const site = (await watched(serviceWorker))[0];
  expect(site?.title).toBe("Streamly");
  expect(site?.docs[0]?.url).toMatch(/watched-terms\.html$/);

  // Unchanged: nothing to report.
  let r = await hook(serviceWorker, "fire-alarm", { name: "watch-check" });
  expect(r.notifications).toEqual([]);

  await fetch(`${FIXTURES}/__set?watched=v2`);
  // CHECK_NOW, the way a person triggers it: the button in the Changes view.
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 400, height: 1100 });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?view=changes`);
  await panel.getByRole("button", { name: "Check for changes now" }).click();
  await expect(panel.getByTestId("check-status")).toContainText("Checked 1 document: 1 changed.");
  r = await hook(serviceWorker, "notifications");
  expect(r.notifications).toHaveLength(1);
  expect(r.notifications[0]).toMatchObject({
    kind: "change",
    title: "Streamly updated its Terms",
    direction: "worse",
  });
  expect(r.notifications[0]?.message).toMatch(/^⚠ Worse for you: new .*arbitration/i);
  expect(await serviceWorker.evaluate(() => chrome.action.getBadgeText({}))).toBe("1");
  expect((await watched(serviceWorker))[0]?.docs[0]?.versions).toHaveLength(2);

  const change = panel.getByTestId("change");
  await expect(change).toHaveAttribute("data-direction", "worse");
  await expect(change).toContainText("Worse for you");
  await expect(change).toContainText("New clauses");
  await change.getByRole("button", { name: "Show what changed" }).click();
  await expect(change.getByTestId("diff").locator("ins").first()).toBeVisible();
  await expect(change.getByTestId("diff")).toContainText(/arbitration/i);
  await panel.screenshot({ path: path.join(SHOTS, "changes.png") });
  // Opening it marks it read and clears the badge.
  await expect.poll(() => serviceWorker.evaluate(() => chrome.action.getBadgeText({}))).toBe("");
  await expect(change).toHaveAttribute("data-read", "true");

  // Stop watching from the Changes view.
  await panel.getByRole("button", { name: "Stop watching Streamly" }).click();
  await expect.poll(async () => (await watched(serviceWorker)).length).toBe(0);
});

test("a cosmetic edit (only the date) updates the hash silently", async ({
  context,
  serviceWorker,
}) => {
  await watchStreamly(context, serviceWorker);
  const before = (await watched(serviceWorker))[0]?.docs[0]?.versions[0]?.hash;
  await fetch(`${FIXTURES}/__set?watched=v1-cosmetic`);
  const r = await hook(serviceWorker, "fire-alarm", { name: "watch-check" });
  expect(r.notifications).toEqual([]);
  const after = (await watched(serviceWorker))[0]?.docs[0];
  expect(after?.versions).toHaveLength(1);
  expect(after?.versions[0]?.hash).not.toBe(before);
});

test("with AI on, the change gets the AI's better-or-worse review", async ({
  context,
  serviceWorker,
}) => {
  await useMockAi(serviceWorker, { autoAi: false });
  await watchStreamly(context, serviceWorker);
  await fetch(`${FIXTURES}/__set?watched=v2`);
  await hook(serviceWorker, "fire-alarm", { name: "watch-check" });
  const changes = await serviceWorker.evaluate(
    async () =>
      (await chrome.storage.local.get("changes")).changes as {
        summary: string;
        notableChanges?: string[];
        direction: string;
      }[],
  );
  expect(changes[0]).toMatchObject({
    direction: "worse",
    summary: expect.stringMatching(/^Mock diff/) as unknown as string,
  });
  expect(changes[0]?.notableChanges).toContain("Disputes now go to arbitration");

  // The weekly digest rolls the week up into one notification.
  const r = await hook(serviceWorker, "fire-alarm", { name: "digest" });
  const digest = r.notifications.find((n) => n.kind === "digest");
  expect(digest?.message).toMatch(
    /^1 terms change \(some worse for you\), 2 new sites checked\.$|^1 terms change \(some worse for you\), 1 new site checked\.$/,
  );
});

test("quiet hours hold notifications until they end; offline checks retry later", async ({
  context,
  serviceWorker,
}) => {
  await watchStreamly(context, serviceWorker);
  await patchSettings(serviceWorker, { quietHours: { start: "00:00", end: "23:59" } });
  await fetch(`${FIXTURES}/__set?watched=v2`);
  let r = await hook(serviceWorker, "fire-alarm", { name: "watch-check" });
  expect(r.notifications).toEqual([]);
  expect(r.alarms.map((a) => a.name)).toContain("quiet-flush");
  r = await hook(serviceWorker, "fire-alarm", { name: "quiet-flush" });
  expect(r.notifications.map((n) => n.kind)).toEqual(["change"]);

  await hook(serviceWorker, "set-online", { online: false });
  r = await hook(serviceWorker, "fire-alarm", { name: "watch-check" });
  expect(r.alarms.map((a) => a.name)).toContain("watch-retry");
  await hook(serviceWorker, "set-online", {});
});

test("Remind me on a trial clause sets an alarm that notifies; reminders can be deleted", async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/signup-checkbox.html`);
  await waitForResult(serviceWorker, "signup-checkbox");
  const tabId = await tabIdOf(serviceWorker, "signup-checkbox");
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 400, height: 1100 });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?tab=${tabId}`);
  const card = panel
    .getByTestId("flag-card")
    .filter({ hasText: "Free trial turns into a paid plan" });
  await card.getByRole("button", { name: "Remind me" }).click();
  const form = card.getByTestId("reminder-form");
  await expect(form).toBeVisible();
  await form.screenshot({ path: path.join(SHOTS, "remind-me.png") });
  await form.getByLabel("Note (optional)").fill("Cancel in Account > Billing");
  await form.getByRole("button", { name: "Set reminder" }).click();
  await expect(card).toContainText("Reminder set");

  let r = await hook(serviceWorker, "alarms");
  const alarm = r.alarms.find((a) => a.name.startsWith("reminder:"));
  expect(alarm).toBeDefined();
  // Fired early by hand, so the text counts the days to the end date rather than "tomorrow".
  r = await hook(serviceWorker, "fire-alarm", { name: alarm?.name ?? "" });
  const n = r.notifications.find((x) => x.kind === "reminder");
  expect(n?.message).toMatch(
    /^Your localhost free trial converts in \d+ days\. Cancel in Account > Billing Manage it here: localhost(?::\d+)?$/,
  );

  await panel.getByRole("button", { name: "Reminders" }).click();
  await expect(panel.getByTestId("reminder")).toHaveCount(1);
  await panel.screenshot({ path: path.join(SHOTS, "reminders.png") });
  await panel.getByRole("button", { name: /^Delete reminder/ }).click();
  await expect(panel.getByTestId("reminder")).toHaveCount(0);
});

test("high-risk sign-up with the chip hidden sends a notification once", async ({
  context,
  serviceWorker,
}) => {
  await patchSettings(serviceWorker, { highRiskNotify: true, showChip: false });
  await hook(serviceWorker, "clear");
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/signup-checkbox.html`);
  await waitForResult(serviceWorker, "signup-checkbox");
  await expect
    .poll(
      async () =>
        (await hook(serviceWorker, "notifications")).notifications.filter(
          (n) => n.kind === "high-risk",
        ).length,
      { timeout: 6000 },
    )
    .toBe(1);
  const n = (await hook(serviceWorker, "notifications")).notifications.find(
    (x) => x.kind === "high-risk",
  );
  expect(n?.title).toBe("High-risk terms on localhost");
});

test("a reminder due in a few seconds fires through the real alarm", async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  await hook(serviceWorker, "clear");
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?view=reminders`);
  // Unpacked extensions aren't held to the 30 s alarm minimum, so a short delay stands in for "now + 1 min".
  await panel.evaluate(async () => {
    const reply = await chrome.runtime.sendMessage<unknown, { ok: boolean; error?: string }>({
      __fp: 1,
      type: "CREATE_REMINDER",
      to: "background",
      payload: {
        id: "soon",
        origin: "https://acme.test",
        title: "Free trial ends",
        when: Date.now() + 2000,
        done: false,
      },
    });
    if (!reply.ok) throw new Error(reply.error);
  });
  await expect(panel.getByTestId("reminder")).toHaveCount(1);
  await expect
    .poll(async () => (await hook(serviceWorker, "notifications")).notifications.map((n) => n.id), {
      timeout: 15_000,
    })
    .toContain("reminder:soon");
  await expect(panel.getByTestId("reminder")).toContainText("reminded");
});
