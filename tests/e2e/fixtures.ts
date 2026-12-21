import { chromium, test as base, type BrowserContext, type Worker } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { FIXTURE_PORT } from "../../playwright.config";

// The test build exposes TEST_HOOK and minute-level alarms (see wxt.config.ts).
const EXTENSION_PATH = path.resolve(import.meta.dirname, "../../.output/chrome-mv3-test");

export const FIXTURES = `http://localhost:${FIXTURE_PORT}`;

interface Fixtures {
  context: BrowserContext;
  serviceWorker: Worker;
  extensionId: string;
}

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright requires the destructuring form.
  context: async ({}, use) => {
    // Branded Chrome 137+ ignores --load-extension (spec §7.10); Playwright's bundled
    // Chromium honours it, including in the new headless mode.
    const context = await chromium.launchPersistentContext(
      mkdtempSync(path.join(tmpdir(), "fineprint-e2e-")),
      {
        channel: "chromium",
        headless: !process.env.HEADED,
        args: [
          `--disable-extensions-except=${EXTENSION_PATH}`,
          `--load-extension=${EXTENSION_PATH}`,
        ],
        viewport: { width: 1280, height: 860 },
      },
    );
    await use(context);
    await context.close();
  },
  serviceWorker: async ({ context }, use) => {
    const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await use(sw);
  },
  extensionId: async ({ serviceWorker }, use) => {
    // chrome-extension://<id>/background.js
    const id = new URL(serviceWorker.url()).host;
    await use(id);
  },
});

export const expect = test.expect;
