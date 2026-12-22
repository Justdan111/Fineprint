// Chrome Web Store assets (docs/store/): five 1280×800 screenshots and a 440×280 promo
// tile, taken from the real extension. Run with `pnpm store-assets`; skipped otherwise.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { BrowserContext, Page } from "@playwright/test";
import {
  MOCK_LLM,
  patchSettings,
  expect,
  FIXTURES,
  hook,
  tabIdOf,
  tabState,
  test,
  useMockAi,
  watched,
  type Worker,
} from "./fixtures";

const OUT = path.resolve(import.meta.dirname, "../../docs/store");
const W = 1280;
const H = 800;
const PANEL = 400;

test.skip(!process.env.STORE, "store assets: run pnpm store-assets");
test.setTimeout(90_000);

const dataUrl = (buf: Buffer) => `data:image/png;base64,${buf.toString("base64")}`;

/** Renders HTML at an exact size and saves it. Text in it is ours (no page or model text). */
async function render(context: BrowserContext, html: string, file: string, w = W, h = H) {
  const p = await context.newPage();
  await p.setViewportSize({ width: w, height: h });
  await p.setContent(html, { waitUntil: "load" });
  await p.screenshot({ path: path.join(OUT, file) });
  await p.close();
}

/** The browser as Chrome shows it with the side panel open: page on the left, panel on the right. */
function withPanel(pageShot: Buffer, panelShot: Buffer): string {
  return `<!doctype html><body style="margin:0;display:flex;width:${W}px;height:${H}px;overflow:hidden;background:#fff">
  <img src="${dataUrl(pageShot)}" style="width:${W - PANEL - 1}px;height:${H}px;object-fit:cover;object-position:left top">
  <div style="width:1px;background:#c9ced6"></div>
  <img src="${dataUrl(panelShot)}" style="width:${PANEL}px;height:${H}px;object-fit:cover;object-position:top">
  </body>`;
}

async function openPanel(
  context: BrowserContext,
  extensionId: string,
  query: string,
): Promise<Page> {
  const panel = await context.newPage();
  await panel.setViewportSize({ width: PANEL, height: H });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?${query}`);
  return panel;
}

async function signupPage(context: BrowserContext, sw: Worker, opts: { ai: boolean }) {
  if (opts.ai) {
    await useMockAi(sw);
    await fetch(`${MOCK_LLM}/__mode?style=store`);
  }
  const page = await context.newPage();
  await page.setViewportSize({ width: W, height: H });
  await page.goto(`${FIXTURES}/store-signup.html`);
  await expect(page.getByTestId("fineprint-chip")).toHaveAttribute("data-state", "high", {
    timeout: 15_000,
  });
  if (opts.ai) {
    await expect
      .poll(async () => (await tabState(sw, "store-signup"))?.result?.mode, { timeout: 15_000 })
      .toBe("ai");
  }
  return page;
}

test("store screenshots and promo tile", async ({ context, serviceWorker, extensionId }) => {
  // 1. The chip on a sign-up page, opened to its summary.
  const page = await signupPage(context, serviceWorker, { ai: true });
  await page.getByTestId("fineprint-chip").locator(".main").click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT, "1-chip.png") });

  // 2. The pause before you agree.
  await page.getByTestId("fineprint-chip").locator(".main").click();
  await page.locator("#agree").click();
  await expect(page.getByTestId("fineprint-gate")).toBeVisible();
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT, "2-before-you-agree.png") });
  await page.keyboard.press("Escape");

  // 3. The report in the side panel, beside the page.
  const tabId = await tabIdOf(serviceWorker, "store-signup");
  const pageShot = await page.screenshot();
  const panel = await openPanel(context, extensionId, `tab=${tabId}`);
  await expect(panel.getByTestId("report")).toHaveAttribute("data-mode", "ai");
  await render(context, withPanel(pageShot, await panel.screenshot()), "3-report.png");

  // 3b. A flag opened up: plain meaning, long run, what to do, the actual wording.
  await panel.getByRole("button", { name: /^Serious/ }).click();
  await panel.getByText("Long run, what to do and the actual wording").first().click();
  await panel.evaluate(() => window.scrollTo(0, 0));
  await render(context, withPanel(pageShot, await panel.screenshot()), "4-clause-detail.png");

  // 4. A change to accepted terms, with the diff.
  await fetch(`${FIXTURES}/__set?watched=v1`);
  const watch = await context.newPage();
  await watch.setViewportSize({ width: W, height: H });
  await watch.goto(`${FIXTURES}/watch-signup.html`);
  await expect
    .poll(async () => (await tabState(serviceWorker, "watch-signup"))?.result?.status, {
      timeout: 15_000,
    })
    .toBe("done");
  await watch.locator("#agree").click();
  if (
    await watch
      .getByTestId("fineprint-gate")
      .isVisible()
      .catch(() => false)
  )
    await watch.getByTestId("fineprint-accept").click();
  await expect.poll(async () => (await watched(serviceWorker)).length, { timeout: 10_000 }).toBe(1);
  await fetch(`${FIXTURES}/__set?watched=v2`);
  await hook(serviceWorker, "fire-alarm", { name: "watch-check" });
  await fetch(`${FIXTURES}/__set?watched=v1`);
  const changes = await openPanel(context, extensionId, "view=changes");
  await changes.getByRole("button", { name: "Show what changed" }).click();
  await changes.getByTestId("diff").evaluate((el: HTMLElement) => {
    // Scroll the diff to the rewritten disputes clause, the part worth seeing.
    const del = el.querySelector<HTMLElement>("del:last-of-type");
    if (del) el.scrollTop = del.offsetTop - el.offsetTop - 40;
  });
  await render(
    context,
    withPanel(await page.screenshot(), await changes.screenshot()),
    "5-changes.png",
  );

  // 5. Settings: free offline by default, optional AI providers. Shown as a typical setup
  // (Anthropic, key masked), not the mock endpoint the other shots used.
  await patchSettings(serviceWorker, {
    provider: "anthropic",
    baseUrl: "",
    model: "",
    apiKey: "sk-ant-placeholder-key-000000",
  });
  const options = await context.newPage();
  await options.setViewportSize({ width: W, height: H });
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.locator("#g-ai").scrollIntoViewIfNeeded();
  await options.evaluate(() => {
    const el = document.getElementById("g-ai");
    if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 40);
  });
  await options.screenshot({ path: path.join(OUT, "6-settings.png") });

  // Promo tile, 440×280: the product's one idea (a clause, marked) in its own type and colours.
  // Single quotes inside font stacks: these go into double-quoted style attributes.
  const serif = `'Iowan Old Style', Charter, 'Palatino Linotype', Georgia, serif`;
  const icon = dataUrl(
    readFileSync(path.resolve(import.meta.dirname, "../../public/icons/icon128.png")),
  );
  await render(
    context,
    `<!doctype html><body style="margin:0;width:440px;height:280px;background:#f6f7f9;color:#1c2333;font-family:-apple-system,'Segoe UI',sans-serif;overflow:hidden">
    <div style="padding:24px 28px 0;display:flex;align-items:center;gap:10px">
      <img src="${icon}" style="width:30px;height:30px;border-radius:7px">
      <span style="font-family:${serif};font-size:22px;font-weight:600">Fineprint</span>
      <span style="margin-left:auto;font-family:${serif};font-size:17px;font-weight:600;color:#c8102e">High risk</span>
    </div>
    <blockquote style="margin:22px 28px 0;padding-left:14px;border-left:4px solid #c8102e;font-family:${serif};font-size:21px;line-height:1.45">
      Any dispute shall be resolved through <span style="background:#f6c9d0;border-radius:2px;padding:0 2px">binding arbitration</span>, and you waive any right to a class action.
    </blockquote>
    <p style="margin:20px 28px 0;font-size:15px;font-weight:600">Read the terms before you agree.</p>
    </body>`,
    "promo-tile-440x280.png",
    440,
    280,
  );
});
