// Fineprint service worker: owns per-tab state, fetches and analyses documents,
// and (from M5) runs alarms, notifications and the watchlist.
import { defineBackground } from "wxt/utils/define-background";
import { helperTabs } from "../../adapters/helperTab";
import { listen } from "../../adapters/messaging";
import { SETTINGS_KEY } from "../../core/settings";
import { clearDocCache } from "../../core/db";
import {
  ADD_URL,
  ANALYZE_TAB,
  CHIP_STATE,
  CLEAR_DATA,
  DELETE_HISTORY,
  TEST_AI,
  EXPORT_DATA,
  IMPORT_DATA,
  GET_HISTORY,
  GET_STATE,
  handle,
  KEEPALIVE_PORT,
  OPEN_PANEL,
  OPEN_SAVED,
  PAGE_SCAN,
  RECORD_ACCEPTANCE,
  WATCH_SITE,
  UNWATCH_SITE,
  CHECK_NOW,
  GET_CHANGES,
  MARK_CHANGE_READ,
  CREATE_REMINDER,
  DELETE_REMINDER,
  GET_REMINDERS,
  TEST_HOOK,
  DATA_CHANGED,
  type SenderInfo,
} from "../../core/messages";
import { buildExport, mergeImport, parseImport } from "../../core/exportData";
import { createReviewer, testConnection } from "../../core/llm/analyzeDocs";
import { aiConfigProblem } from "../../core/llm/providerInfo";
import { validateSettings } from "../../core/settings";
import { hostOf, originOf } from "../../core/util/url";
import { broadcast } from "../../adapters/messaging";
import {
  maybeNotifyHighRisk,
  onAlarm,
  onNotificationClicked,
  refreshUnreadBadge,
  removeReminder,
  runWatchCheck,
  saveReminder,
  setOnline,
  syncAlarms,
  unwatch,
  watchedSummaries,
  watchTab,
} from "./alerts";
import { analyzeTab, setAiFactory } from "./analysis";
import { store } from "./services";
import { forgetTab, getTab, publicState, publish, resetTab, saveTab } from "./state";

function tabIdOf(payload: { tabId?: number | undefined }, sender: SenderInfo): number {
  // Content scripts may only act on their own tab; only Fineprint's pages may name another.
  const id = sender.fromExtensionPage ? (payload.tabId ?? sender.tabId) : sender.tabId;
  if (id === undefined)
    throw new Error("No tab to work on. Open Fineprint from the page you want to check.");
  return id;
}

// The provider URL is the user's own choice (Ollama is on localhost), so it isn't
// SSRF-filtered like document links; cookies are still never sent (credentials: "omit").
const aiFetch = (url: string, init: RequestInit) => fetch(url, init);
setAiFactory((s) => (s.aiEnabled && !aiConfigProblem(s) ? createReviewer(s, aiFetch) : undefined));

/** Test builds only (PLAN #9): lets e2e read raised notifications and fire alarms on demand. */
async function testHook(req: {
  action: "notifications" | "clear" | "alarms" | "fire-alarm" | "set-online";
  name?: string | undefined;
  online?: boolean | undefined;
}) {
  if (!__FP_TEST__) throw new Error("Test hooks are only available in test builds.");
  if (req.action === "clear") await store.clearNotificationLog();
  if (req.action === "fire-alarm" && req.name) await onAlarm(req.name);
  if (req.action === "set-online") setOnline(req.online);
  const alarms = (await chrome.alarms.getAll()).map((a) => ({
    name: a.name,
    scheduledTime: a.scheduledTime,
  }));
  return { notifications: await store.getNotificationLog(), alarms };
}
if (__FP_TEST__) {
  // The service worker can't message itself, so Playwright calls this through sw.evaluate.
  (globalThis as unknown as { __fpTest: typeof testHook }).__fpTest = testHook;
}

/**
 * For messages only the side panel and settings page send. Content scripts share the
 * extension's messaging, so a compromised page renderer could otherwise wipe, export or
 * overwrite user data through them.
 */
function pagesOnly<Req, Res>(fn: (req: Req, sender: SenderInfo) => Res) {
  return (req: Req, sender: SenderInfo): Res => {
    if (!sender.fromExtensionPage)
      throw new Error("This action is only available from Fineprint's own pages.");
    return fn(req, sender);
  };
}

export default defineBackground({
  type: "module",
  main() {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

    chrome.runtime.onInstalled.addListener(({ reason }) => {
      void (async () => {
        // Rewrites old or partial settings in the current shape, under the single key (spec §7.3).
        await store.saveSettings(await store.getSettings());
        if (reason === "install" && !__FP_TEST__) {
          await chrome.runtime.openOptionsPage();
        }
      })();
    });

    const startup = async () => {
      await syncAlarms(await store.getSettings());
      await refreshUnreadBadge();
    };
    chrome.runtime.onStartup.addListener(() => void startup());
    chrome.runtime.onInstalled.addListener(() => void startup());
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && SETTINGS_KEY in changes) void store.getSettings().then(syncAlarms);
    });
    chrome.alarms.onAlarm.addListener((a) => {
      void onAlarm(a.name).catch((e: unknown) => {
        console.error(`[fineprint] alarm ${a.name} failed:`, e);
      });
    });
    chrome.notifications.onClicked.addListener((id) => void onNotificationClicked(id));

    chrome.tabs.onRemoved.addListener((tabId) => void forgetTab(tabId));
    chrome.tabs.onUpdated.addListener((tabId, info) => {
      if (info.status !== "loading" || !info.url) return;
      const url = info.url;
      void getTab(tabId).then((t) => {
        // On a cold start Chrome can deliver this event after the new page's PAGE_SCAN;
        // resetting then would wipe the scan we just received. Same URL means same page.
        if (t.scan?.pageUrl !== url.split("#")[0]) return resetTab(tabId);
      });
    });

    // Long AI calls: an open port from the side panel, pinged every 20 s, keeps the worker alive (spec §7.8).
    chrome.runtime.onConnect.addListener((port) => {
      if (port.name !== KEEPALIVE_PORT) return;
      port.onMessage.addListener(() => {
        port.postMessage({ pong: Date.now() });
      });
    });

    listen("background", [
      handle(PAGE_SCAN, async (scan, sender) => {
        const tabId = sender.tabId;
        if (tabId === undefined || helperTabs.has(tabId)) return { ok: true };
        // The content script reports its own page. Anything else (a page doc for another
        // origin, a non-web URL) is dropped rather than trusted (PLAN #40).
        const senderOrigin = sender.url ? originOf(sender.url) : "";
        if (!/^https?:/.test(scan.pageUrl) || originOf(scan.pageUrl) !== senderOrigin)
          return { ok: true };
        if (scan.currentPageDoc && originOf(scan.currentPageDoc.url) !== senderOrigin)
          scan.currentPageDoc = null;
        const t = await getTab(tabId);
        const samePage = t.scan?.pageUrl === scan.pageUrl;
        t.scan = { ...scan, manualUrls: samePage ? (t.scan?.manualUrls ?? []) : [] };
        if (!samePage) {
          // A single-page app changed route: the old result is for another page.
          t.result = null;
          delete t.acknowledged;
          delete t.highRiskNotified;
        }
        await publish(tabId);
        const s = await store.getSettings();
        const worthIt = scan.agreeCount > 0 || !!scan.currentPageDoc;
        const stale = !t.result || t.result.status === "error";
        if (s.autoAnalyze && worthIt && stale) void analyzeTab(tabId, { ai: s.autoAi });
        return { ok: true };
      }),

      handle(ANALYZE_TAB, (req, sender) => {
        const tabId = tabIdOf(req, sender);
        void analyzeTab(tabId, {
          force: !!req.force,
          ai: req.ai !== false,
          confirmCost: !!req.confirmCost,
        });
        return { ok: true };
      }),

      handle(
        ADD_URL,
        pagesOnly(async ({ tabId, url }) => {
          const t = await getTab(tabId);
          t.scan ??= {
            pageUrl: url,
            pageTitle: hostOf(url),
            links: [],
            agreeCount: 0,
            checkboxCount: 0,
            clickwrapCount: 0,
            currentPageDoc: null,
            manualUrls: [],
            at: Date.now(),
          };
          t.scan.manualUrls = [...new Set([...t.scan.manualUrls, url])];
          await saveTab(tabId);
          void analyzeTab(tabId, { force: true });
          return { ok: true };
        }),
      ),

      handle(OPEN_PANEL, (_req, sender) => {
        // Synchronous first statement: sidePanel.open() only works inside the click's user gesture (spec §7.9).
        if (sender.tabId === undefined) return { ok: false, error: "No tab" };
        return chrome.sidePanel.open({ tabId: sender.tabId }).then(
          () => ({ ok: true }),
          (e: unknown) => ({ ok: false, error: String(e) }),
        );
      }),

      handle(
        GET_STATE,
        pagesOnly(async ({ tabId }) => publicState(await getTab(tabId))),
      ),

      handle(RECORD_ACCEPTANCE, async (req, sender) => {
        const tabId = tabIdOf(req, sender);
        const t = await getTab(tabId);
        t.acknowledged = true;
        await publish(tabId);
        if (t.scan) await store.patchHistory(hostOf(t.scan.pageUrl), { accepted: true });
        // Accepting starts watching the terms for changes (spec §4.7 A). Not being able to
        // read them right now shouldn't fail the acceptance itself.
        void watchTab(tabId, true).catch((e: unknown) => {
          console.warn("[fineprint] couldn't watch after acceptance:", e);
        });
        return { ok: true };
      }),

      handle(CHIP_STATE, async ({ visible }, sender) => {
        if (sender.tabId === undefined) return { ok: true };
        const t = await getTab(sender.tabId);
        t.chipVisible = visible;
        await saveTab(sender.tabId);
        // Closing the chip on a high-risk sign-up is when the notification matters.
        if (!visible) await maybeNotifyHighRisk(sender.tabId);
        return { ok: true };
      }),

      handle(
        GET_HISTORY,
        pagesOnly(() => store.getHistory()),
      ),
      handle(
        DELETE_HISTORY,
        pagesOnly(async ({ host }) => {
          await store.deleteHistory(host);
          return { ok: true };
        }),
      ),
      handle(
        OPEN_SAVED,
        pagesOnly(async ({ cacheKey }) => (await store.getCached(cacheKey)) ?? null),
      ),

      handle(
        WATCH_SITE,

        pagesOnly(async ({ tabId }) => {
          if (tabId === undefined)
            throw new Error("Open the panel from the site you want to watch.");

          await watchTab(tabId, false);

          return { ok: true };
        }),
      ),

      handle(
        UNWATCH_SITE,

        pagesOnly(async ({ origin }) => {
          await unwatch(origin);

          return { ok: true };
        }),
      ),

      handle(
        CHECK_NOW,

        pagesOnly(({ origin }) => runWatchCheck(origin)),
      ),

      handle(
        GET_CHANGES,

        pagesOnly(async () => ({
          changes: await store.getChanges(),
          watched: await watchedSummaries(),
        })),
      ),

      handle(
        MARK_CHANGE_READ,

        pagesOnly(async ({ id }) => {
          await store.markChangeRead(id);

          await refreshUnreadBadge();

          void broadcast(DATA_CHANGED, { what: "changes" });

          return { ok: true };
        }),
      ),

      handle(
        CREATE_REMINDER,

        pagesOnly(async (r) => {
          await saveReminder(r);

          return { ok: true };
        }),
      ),

      handle(
        DELETE_REMINDER,

        pagesOnly(async ({ id }) => {
          await removeReminder(id);

          return { ok: true };
        }),
      ),

      handle(
        GET_REMINDERS,

        pagesOnly(() => store.getReminders()),
      ),

      handle(TEST_HOOK, pagesOnly(testHook)),

      handle(
        TEST_AI,

        pagesOnly(async ({ settings }) => {
          const v = validateSettings(settings);

          if (!v.ok) return { ok: false, error: v.error };

          return testConnection(v.settings, aiFetch);
        }),
      ),

      handle(
        EXPORT_DATA,
        pagesOnly(async () =>
          buildExport(
            {
              settings: await store.getSettings(),
              history: await store.getHistory(),
              reminders: await store.getReminders(),
              changes: await store.getChanges(),
            },
            Date.now(),
          ),
        ),
      ),
      handle(
        IMPORT_DATA,
        pagesOnly(async ({ bundle }) => {
          const merged = mergeImport(
            {
              settings: await store.getSettings(),
              history: await store.getHistory(),
              reminders: await store.getReminders(),
              changes: await store.getChanges(),
            },
            parseImport(bundle),
          );
          await store.saveSettings(merged.settings);
          await store.replaceAll(merged);
          return { ok: true };
        }),
      ),

      handle(
        CLEAR_DATA,
        pagesOnly(async ({ what }) => {
          await store.clearCache();
          await clearDocCache();
          if (what === "all") await store.deleteHistory();
          return { ok: true };
        }),
      ),
    ]);
  },
});
