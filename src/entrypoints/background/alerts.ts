// Alerts (spec §4.7): alarms, the watchlist check, reminders, digest, quiet hours,
// notifications and the unread badge. Decisions live in core/; this file is the chrome side.
import { broadcast } from "../../adapters/messaging";
import { commitChecked, deleteWatched, getWatched, listWatched, putWatched } from "../../core/db";
import { getDocument } from "../../core/fetchDoc";
import { reviewChange } from "../../core/llm/diffReview";
import { aiConfigProblem } from "../../core/llm/providerInfo";
import type { FetchFn } from "../../core/llm/providers";
// The panel reads PANEL_VIEW_KEY: a notification click can't pass URL params to an open panel.
import { DATA_CHANGED, PANEL_VIEW_KEY } from "../../core/messages";
import { pickDocs } from "../../core/pickDocs";
import {
  brandFrom,
  changeNotification,
  digestNotification,
  highRiskNotification,
  REMINDER_ALARM,
  reminderAlarm,
  reminderNotification,
} from "../../core/reminders";
import type {
  LegalDoc,
  NotificationRecord,
  Reminder,
  Settings,
  WatchedSite,
} from "../../core/types";
import { sleep } from "../../core/util/pool";
import { DAY_MS, inQuietHours, quietHoursEnd } from "../../core/util/time";
import { hostOf, originOf } from "../../core/util/url";
import { checkSites } from "../../core/watch/checkChanges";
import { summarize, watchDocs } from "../../core/watch/watchlist";
import { setUnreadBadge } from "./badge";
import { fetchDeps, store } from "./services";
import { getTab, saveTab } from "./state";

export const WATCH_ALARM = "watch-check";
export const WATCH_RETRY_ALARM = "watch-retry";
export const DIGEST_ALARM = "digest";
export const QUIET_ALARM = "quiet-flush";

/** Test builds can pretend to be offline (TEST_HOOK set-online). */
let onlineOverride: boolean | undefined;
export function setOnline(v: boolean | undefined): void {
  onlineOverride = v;
}
const isOnline = () => onlineOverride ?? navigator.onLine;

// ── alarms ──

export async function syncAlarms(s: Settings): Promise<void> {
  const period =
    s.watchFrequency === "daily"
      ? DAY_MS / 60_000
      : s.watchFrequency === "weekly"
        ? (7 * DAY_MS) / 60_000
        : 0;
  const existing = await chrome.alarms.get(WATCH_ALARM);
  if (!period) await chrome.alarms.clear(WATCH_ALARM);
  else if (existing?.periodInMinutes !== period) {
    // First check a few minutes after install or a change, then on the period.
    await chrome.alarms.create(WATCH_ALARM, { delayInMinutes: 5, periodInMinutes: period });
  }
  if (!s.weeklyDigest) await chrome.alarms.clear(DIGEST_ALARM);
  else if (!(await chrome.alarms.get(DIGEST_ALARM))) {
    await chrome.alarms.create(DIGEST_ALARM, {
      delayInMinutes: (7 * DAY_MS) / 60_000,
      periodInMinutes: (7 * DAY_MS) / 60_000,
    });
  }
  // Reminder alarms survive restarts, but not every update path: recreate any that are missing.
  const now = Date.now();
  for (const r of await store.getReminders()) {
    if (r.done || r.when <= now) continue;
    if (!(await chrome.alarms.get(reminderAlarm(r.id))))
      await chrome.alarms.create(reminderAlarm(r.id), { when: r.when });
  }
}

export async function onAlarm(name: string): Promise<void> {
  if (name === WATCH_ALARM || name === WATCH_RETRY_ALARM) await runWatchCheck();
  else if (name === DIGEST_ALARM) await sendDigest();
  else if (name === QUIET_ALARM) await flushPending();
  else if (name.startsWith(REMINDER_ALARM)) await fireReminder(name.slice(REMINDER_ALARM.length));
}

// ── notifications ──

async function show(n: NotificationRecord): Promise<void> {
  try {
    await chrome.notifications.create(n.id, {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon128.png"),
      title: n.title,
      message: n.message,
      priority: n.kind === "change" && n.direction === "worse" ? 2 : 0,
    });
  } catch (e) {
    // The change is already saved and badged; a notification failing mustn't lose the rest of the run.
    console.error(`[fineprint] couldn't show the "${n.title}" notification:`, e);
    return;
  }
  if (__FP_TEST__) await store.logNotification(n);
}

/** Shows now, or holds until quiet hours end (PLAN decision 7). */
export async function notify(n: NotificationRecord): Promise<void> {
  const s = await store.getSettings();
  const now = new Date();
  if (s.quietHours && inQuietHours(s.quietHours, now)) {
    const pending = await store.getPending();
    await store.setPending([...pending.filter((p) => p.id !== n.id), n]);
    await chrome.alarms.create(QUIET_ALARM, { when: quietHoursEnd(s.quietHours, now) });
    return;
  }
  await show(n);
}

async function flushPending(): Promise<void> {
  const pending = await store.getPending();
  await store.setPending([]);
  for (const n of pending) await show(n);
}

export async function openChangesView(windowId?: number): Promise<void> {
  await chrome.storage.session.set({ [PANEL_VIEW_KEY]: "changes" });
  try {
    // A notification click may or may not count as the user gesture sidePanel.open needs.
    const win = windowId ?? (await chrome.windows.getLastFocused()).id;
    if (win === undefined) throw new Error("no window");
    await chrome.sidePanel.open({ windowId: win });
  } catch {
    await chrome.tabs.create({ url: chrome.runtime.getURL("sidepanel.html?view=changes") });
  }
}

export async function onNotificationClicked(id: string): Promise<void> {
  await chrome.notifications.clear(id);
  if (id.startsWith("change:") || id.startsWith("digest:")) return openChangesView();
  if (id.startsWith("reminder:")) {
    const r = (await store.getReminders()).find((x) => `reminder:${x.id}` === id);
    if (r) await chrome.tabs.create({ url: r.origin });
    return;
  }
  if (id.startsWith("high-risk:")) {
    const tabId = Number(id.slice("high-risk:".length));
    try {
      const tab = await chrome.tabs.update(tabId, { active: true });
      if (tab?.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
      await chrome.sidePanel.open({ tabId });
    } catch {
      await chrome.tabs.create({ url: chrome.runtime.getURL(`sidepanel.html?tab=${tabId}`) });
    }
  }
}

export async function refreshUnreadBadge(): Promise<void> {
  await setUnreadBadge(await store.unreadChangeCount());
}

// ── watchlist ──

async function docsForTab(
  tabId: number,
): Promise<{ origin: string; docs: LegalDoc[]; pageUrl: string }> {
  const t = await getTab(tabId);
  if (!t.scan) throw new Error("There's nothing to watch on this tab yet. Check its terms first.");
  const s = await store.getSettings();
  const docs: LegalDoc[] = t.scan.currentPageDoc ? [t.scan.currentPageDoc] : [];
  const readOk = new Set(t.result?.docs.filter((d) => d.ok).map((d) => d.url));
  for (const target of pickDocs(t.scan, s.maxDocs)) {
    // Prefer exactly the documents the report read; they're in the document cache.
    if (readOk.size && !readOk.has(target.url)) continue;
    try {
      docs.push(await getDocument(target, fetchDeps));
    } catch {
      // A document that can't be read now just isn't watched; the report already said why.
    }
  }
  if (!docs.length) throw new Error("Fineprint couldn't read any terms on this site to watch.");
  return { origin: originOf(t.scan.pageUrl), docs, pageUrl: t.scan.pageUrl };
}

export async function watchTab(tabId: number, accepted: boolean): Promise<WatchedSite> {
  const { origin, docs, pageUrl } = await docsForTab(tabId);
  const now = Date.now();
  const site = await watchDocs(
    await getWatched(origin),
    {
      origin,
      title: brandFrom(
        docs.map((d) => d.title),
        origin,
      ),
      pageUrl,
      ...(accepted ? { acceptedAt: now } : {}),
    },
    docs,
    now,
  );
  await putWatched([site]);
  await store.setWatchIndex([...(await store.getWatchIndex()), origin]);
  await store.patchHistory(hostOf(pageUrl), {
    watched: true,
    ...(accepted ? { accepted: true } : {}),
  });
  void broadcast(DATA_CHANGED, { what: "changes" });
  void broadcast(DATA_CHANGED, { what: "history" });
  return site;
}

export async function unwatch(origin: string): Promise<void> {
  await deleteWatched(origin);
  await store.setWatchIndex((await store.getWatchIndex()).filter((o) => o !== origin));
  await store.patchHistory(hostOf(origin), { watched: false });
  void broadcast(DATA_CHANGED, { what: "changes" });
}

let checking: Promise<{ checked: number; changed: number; errors: string[] }> | null = null;

export function runWatchCheck(
  origin?: string,
): Promise<{ checked: number; changed: number; errors: string[] }> {
  // One check at a time: an alarm and a "Check now" click shouldn't double-fetch.
  checking ??= doWatchCheck(origin).finally(() => {
    checking = null;
  });
  return checking;
}

const aiFetch: FetchFn = (url, init) => fetch(url, init);

async function doWatchCheck(
  origin?: string,
): Promise<{ checked: number; changed: number; errors: string[] }> {
  if (!isOnline()) {
    // Try again in half an hour rather than recording a run of failed fetches.
    await chrome.alarms.create(WATCH_RETRY_ALARM, { delayInMinutes: 30 });
    return {
      checked: 0,
      changed: 0,
      errors: ["You're offline, so Fineprint will check again later."],
    };
  }
  const s = await store.getSettings();
  const all = await listWatched();
  const sites = origin ? all.filter((w) => w.origin === origin) : all;
  const useAi = s.aiEnabled && !aiConfigProblem(s);
  const result = await checkSites(sites, {
    fetchDoc: (doc, site) =>
      // Watch checks run in the background: no helper tabs, and always a fresh copy. The
      // original page decides whether a private-network address is acceptable (PLAN #25).
      getDocument(
        { url: doc.url, type: doc.type, manual: false, pageUrl: doc.pageUrl ?? site.origin },
        fetchDeps,
        {
          force: true,
          noHelper: true,
        },
      ),
    ...(useAi
      ? { review: (pairs: { before: string; after: string }[]) => reviewChange(s, aiFetch, pairs) }
      : {}),
    now: () => Date.now(),
    // Jitter between fetches (spec); short in test builds so e2e stays quick.
    pause: () => sleep(__FP_TEST__ ? 20 : 1500 + Math.random() * 3500),
  });
  // The check took a while: a site unwatched meanwhile must stay unwatched.
  const kept = await commitChecked(sites, result.sites);
  for (const c of result.changes.filter((x) => kept.has(x.origin))) {
    await store.addChange(c);
    const site = result.sites.find((x) => x.origin === c.origin);
    const type = site?.docs.find((d) => d.url === c.docUrl)?.type ?? "terms";
    if (s.notifyOn === "any" || c.direction === "worse") {
      await notify(changeNotification(c, site?.title ?? "", type));
    }
  }
  if (result.changes.some((c) => kept.has(c.origin))) {
    await refreshUnreadBadge();
    void broadcast(DATA_CHANGED, { what: "changes" });
  }
  if (result.errors.length) console.warn("[fineprint] watch check:", result.errors);
  return { checked: result.checked, changed: result.changes.length, errors: result.errors };
}

export async function watchedSummaries() {
  return (await listWatched()).map(summarize).sort((a, b) => b.watchedSince - a.watchedSince);
}

// ── reminders ──

export async function saveReminder(r: Reminder): Promise<void> {
  if (r.when <= Date.now()) throw new Error("Pick a reminder time in the future.");
  await store.upsertReminder(r);
  await chrome.alarms.create(reminderAlarm(r.id), { when: r.when });
  void broadcast(DATA_CHANGED, { what: "reminders" });
}

export async function removeReminder(id: string): Promise<void> {
  await store.deleteReminder(id);
  await chrome.alarms.clear(reminderAlarm(id));
  void broadcast(DATA_CHANGED, { what: "reminders" });
}

async function fireReminder(id: string): Promise<void> {
  const r = (await store.getReminders()).find((x) => x.id === id);
  if (!r || r.done) return;
  await notify(reminderNotification(r, Date.now()));
  await store.upsertReminder({ ...r, done: true });
  void broadcast(DATA_CHANGED, { what: "reminders" });
}

// ── digest ──

async function sendDigest(): Promise<void> {
  const n = digestNotification(
    {
      changes: await store.getChanges(),
      reminders: await store.getReminders(),
      checked: await store.getHistory(),
    },
    Date.now(),
  );
  if (n) await notify(n);
}

// ── high-risk sign-up (spec §4.7 C) ──

/** Notifies once per page when a high-risk sign-up has no visible chip to warn the user. */
export async function maybeNotifyHighRisk(tabId: number): Promise<void> {
  const s = await store.getSettings();
  if (!s.highRiskNotify) return;
  const t = await getTab(tabId);
  const r = t.result;
  if (!t.scan || !r || r.status !== "done" || r.verdict !== "high") return;
  if (t.scan.agreeCount === 0 || t.chipVisible || t.highRiskNotified || t.acknowledged) return;
  t.highRiskNotified = true;
  await saveTab(tabId);
  await notify(highRiskNotification(tabId, hostOf(t.scan.pageUrl), r.flags.length, Date.now()));
}
