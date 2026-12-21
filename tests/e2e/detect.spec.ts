import { badgeText, expect, FIXTURES, tabState, test, waitForResult } from "./fixtures";

test("checkbox sign-up: detected and analysed as high risk within 5 s", async ({
  context,
  serviceWorker,
}) => {
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/signup-checkbox.html`);
  const result = await waitForResult(serviceWorker, "signup-checkbox", 5000);
  expect(result.status).toBe("done");
  expect(result.verdict).toBe("high");
  expect(result.mode).toBe("rules");
  expect(result.docs.filter((d) => d.ok)).toHaveLength(2);
  expect(result.flags.map((f) => f.id)).toEqual(
    expect.arrayContaining(["arbitration", "auto-renew", "sell-data"]),
  );
  expect(await badgeText(serviceWorker, "signup-checkbox")).toBe("!");
  const state = await tabState(serviceWorker, "signup-checkbox");
  expect(state?.scan?.checkboxCount).toBe(1);
});

test("scanning stays under the 15 ms budget", async ({ context, serviceWorker }) => {
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/terms-aggressive.html`);
  await waitForResult(serviceWorker, "terms-aggressive.html");
  const ms = Number(await page.evaluate(() => document.documentElement.dataset.fineprintScanMs));
  expect(ms).toBeGreaterThan(0);
  expect(ms).toBeLessThan(15);
});

test("clickwrap sign-up is detected and analysed", async ({ context, serviceWorker }) => {
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/signup-clickwrap.html`);
  const result = await waitForResult(serviceWorker, "signup-clickwrap");
  expect(result.verdict).toBe("high");
  expect((await tabState(serviceWorker, "signup-clickwrap"))?.scan?.clickwrapCount).toBe(1);
});

test("cookie banner: nothing detected, nothing analysed", async ({ context, serviceWorker }) => {
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/cookie-banner.html`);
  await expect
    .poll(async () => (await tabState(serviceWorker, "cookie-banner"))?.scan)
    .not.toBeNull();
  await page.waitForTimeout(1500);
  const state = await tabState(serviceWorker, "cookie-banner");
  expect(state?.scan?.agreeCount).toBe(0);
  expect(state?.result).toBeNull();
  expect(await badgeText(serviceWorker, "cookie-banner")).toBe("");
});

test("single-page app: a sign-up modal injected later is detected", async ({
  context,
  serviceWorker,
}) => {
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/spa-modal.html`);
  await page.waitForSelector("#spa-agree");
  const result = await waitForResult(serviceWorker, "spa-modal", 6000);
  expect(result.verdict).toBe("high");
  expect((await tabState(serviceWorker, "spa-modal"))?.scan?.agreeCount).toBe(1);
});

test("a terms page read directly is recognised and analysed in place", async ({
  context,
  serviceWorker,
}) => {
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/terms-aggressive.html`);
  const result = await waitForResult(serviceWorker, "terms-aggressive.html");
  expect(result.verdict).toBe("high");
  expect(result.docs[0]?.url).toBe(`${FIXTURES}/terms-aggressive.html`);
  expect(
    (await tabState(serviceWorker, "terms-aggressive.html"))?.scan?.currentPageDoc,
  ).not.toBeNull();
});

test("JavaScript-rendered terms are read through a helper tab that closes again", async ({
  context,
  serviceWorker,
}) => {
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/js-signup.html`);
  const result = await waitForResult(serviceWorker, "js-signup", 20_000);
  const doc = result.docs.find((d) => d.url.includes("js-terms"));
  expect(doc?.ok).toBe(true);
  expect(result.flags.map((f) => f.id)).toEqual(
    expect.arrayContaining(["arbitration", "content-license"]),
  );
  await expect
    .poll(() => context.pages().filter((p) => p.url().includes("js-terms")).length)
    .toBe(0);
  // The helper tab's own scan must not have started an analysis of its own.
  expect(await tabState(serviceWorker, "js-terms")).toBeNull();
});

test("PDF terms are extracted and analysed", async ({ context, serviceWorker }) => {
  const page = await context.newPage();
  await page.goto(`${FIXTURES}/pdf-signup.html`);
  const result = await waitForResult(serviceWorker, "pdf-signup", 10_000);
  const doc = result.docs.find((d) => d.url.endsWith("terms.pdf"));
  expect(doc).toMatchObject({ ok: true });
  expect(result.flags.map((f) => f.id)).toEqual(
    expect.arrayContaining(["auto-renew", "arbitration", "sensitive-data"]),
  );
});
