import { chromium, test as base, type BrowserContext, type Worker } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { FIXTURE_PORT, MOCK_LLM_PORT } from "../../playwright.config";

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

interface TabStateLike {
  scan: {
    agreeCount: number;
    checkboxCount: number;
    clickwrapCount: number;
    currentPageDoc: unknown;
    links: { url: string }[];
  } | null;
  result: {
    status: string;
    verdict: string;
    score: number;
    mode: string;
    summary?: string;
    flags: { id: string; title: string; verified?: boolean; source: string }[];
    docs: { url: string; ok: boolean; error?: string; chars?: number }[];
  } | null;
  acknowledged?: boolean;
}

/** Reads a tab's state straight from the service worker's session storage. */
export async function tabState(sw: Worker, urlPart: string): Promise<TabStateLike | null> {
  return sw.evaluate(async (part) => {
    const tabs = await chrome.tabs.query({});
    const tab = tabs.find((t) => t.url?.includes(part));
    if (tab?.id === undefined) return null;
    const key = `tab:${tab.id}`;
    const r = await chrome.storage.session.get(key);
    return (r[key] as TabStateLike | undefined) ?? null;
  }, urlPart);
}

export async function waitForResult(
  sw: Worker,
  urlPart: string,
  timeout = 8000,
): Promise<NonNullable<TabStateLike["result"]>> {
  let last: TabStateLike | null = null;
  await expect
    .poll(
      async () => {
        last = await tabState(sw, urlPart);
        return last?.result?.status;
      },
      { timeout },
    )
    .toMatch(/done|error/);
  return (last as TabStateLike | null)?.result as NonNullable<TabStateLike["result"]>;
}

export async function badgeText(sw: Worker, urlPart: string): Promise<string> {
  return sw.evaluate(async (part) => {
    const tab = (await chrome.tabs.query({})).find((t) => t.url?.includes(part));
    return chrome.action.getBadgeText({ tabId: tab?.id ?? -1 });
  }, urlPart);
}

export async function tabIdOf(sw: Worker, urlPart: string): Promise<number> {
  const id = await sw.evaluate(
    async (part) => (await chrome.tabs.query({})).find((t) => t.url?.includes(part))?.id,
    urlPart,
  );
  if (id === undefined) throw new Error(`no tab for ${urlPart}`);
  return id;
}

export const SHOTS = path.resolve(import.meta.dirname, "../../docs/screenshots");

export const MOCK_LLM = `http://localhost:${MOCK_LLM_PORT}`;

/** Points the extension's AI at the mock LLM (custom OpenAI-compatible provider, no key). */
export async function useMockAi(sw: Worker, extra: Record<string, unknown> = {}): Promise<void> {
  await fetch(`${MOCK_LLM}/__reset`);
  // onInstalled writes the defaults; writing before it lands would get clobbered.
  await expect
    .poll(() => sw.evaluate(async () => !!(await chrome.storage.local.get("settings")).settings))
    .toBe(true);
  await sw.evaluate(
    async ({ base, extra }) => {
      const cur = ((await chrome.storage.local.get("settings")).settings ?? {}) as Record<
        string,
        unknown
      >;
      await chrome.storage.local.set({
        settings: {
          ...cur,
          version: 1,
          aiEnabled: true,
          autoAi: true,
          provider: "custom",
          baseUrl: `${base}/v1`,
          model: "mock",
          apiKey: "",
          ...extra,
        },
      });
    },
    { base: MOCK_LLM, extra },
  );
}

export async function mockRequests(): Promise<
  { kind: string; auth: string | null; cookie: string | null }[]
> {
  return (await fetch(`${MOCK_LLM}/__requests`)).json() as Promise<
    { kind: string; auth: string | null; cookie: string | null }[]
  >;
}

type HookAction = "notifications" | "clear" | "alarms" | "fire-alarm" | "set-online";
export interface HookResult {
  notifications: { id: string; kind: string; title: string; message: string; direction?: string }[];
  alarms: { name: string; scheduledTime: number }[];
}

/** Calls the test build's TEST_HOOK inside the service worker. */
export function hook(
  sw: Worker,
  action: HookAction,
  extra: { name?: string; online?: boolean } = {},
): Promise<HookResult> {
  return sw.evaluate(
    ({ action, extra }) =>
      (globalThis as unknown as { __fpTest: (r: unknown) => Promise<HookResult> }).__fpTest({
        action,
        ...extra,
      }),
    { action, extra },
  );
}

/** Watched sites straight from IndexedDB (blobs dropped). */
export function watched(sw: Worker): Promise<
  {
    origin: string;
    title: string;
    unreadChanges: number;
    docs: { url: string; versions: { hash: string }[] }[];
  }[]
> {
  return sw.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("fineprint");
        req.onerror = () => {
          reject(req.error ?? new Error("couldn't open IndexedDB"));
        };
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("watched")) {
            resolve([]);
            return;
          }
          const all = db.transaction("watched").objectStore("watched").getAll();
          all.onsuccess = () => {
            resolve(
              (
                all.result as {
                  origin: string;
                  title: string;
                  unreadChanges: number;
                  docs: { url: string; versions: { hash: string }[] }[];
                }[]
              ).map((s) => ({
                origin: s.origin,
                title: s.title,
                unreadChanges: s.unreadChanges,
                docs: s.docs.map((d) => ({
                  url: d.url,
                  versions: d.versions.map((v) => ({ hash: v.hash })),
                })),
              })),
            );
          };
        };
      }),
  );
}

export async function patchSettings(sw: Worker, patch: Record<string, unknown>): Promise<void> {
  await expect
    .poll(() => sw.evaluate(async () => !!(await chrome.storage.local.get("settings")).settings))
    .toBe(true);
  await sw.evaluate(async (patch) => {
    const cur = (await chrome.storage.local.get("settings")).settings as Record<string, unknown>;
    await chrome.storage.local.set({ settings: { ...cur, ...patch } });
  }, patch);
}
export type { Worker };
