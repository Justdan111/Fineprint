// Typed access to chrome.storage.local (spec §6.2) over an injected key-value store,
// so the bookkeeping (caps, LRU, validation) is unit-testable without Chrome.
import * as z from "zod/mini";
import {
  AnalysisResultSchema,
  HistoryEntrySchema,
  NotificationRecordSchema,
  ReminderSchema,
  TermsChangeSchema,
} from "./schemas";
import { migrateSettings, SETTINGS_KEY } from "./settings";
import type {
  AnalysisResult,
  HistoryEntry,
  NotificationRecord,
  Reminder,
  Settings,
  TermsChange,
} from "./types";

export interface KV {
  get(key: string): Promise<unknown>;
  set(values: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

export const MAX_HISTORY = 200;
export const MAX_CACHE = 100;
export const MAX_CHANGES = 100;

const K = {
  history: "history",
  reminders: "reminders",
  changes: "changes",
  watchIndex: "watch:index",
  cacheIndex: "analysis:index",
  notifications: "test:notifications",
  pending: "pendingNotifications",
} as const;

/** Reads an array, keeping valid items: one corrupt entry shouldn't cost the user their whole history. */
async function readList<T>(kv: KV, key: string, schema: z.ZodMiniType<T>): Promise<T[]> {
  const raw = await kv.get(key);
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  for (const item of raw) {
    const r = schema.safeParse(item);
    if (r.success) out.push(r.data);
  }
  return out;
}

export function createStore(kv: KV) {
  return {
    kv,

    async getSettings(): Promise<Settings> {
      return migrateSettings(await kv.get(SETTINGS_KEY));
    },
    async saveSettings(s: Settings): Promise<void> {
      await kv.set({ [SETTINGS_KEY]: s });
    },

    // ── history ──
    getHistory: () => readList(kv, K.history, HistoryEntrySchema),
    async addHistory(entry: HistoryEntry): Promise<void> {
      const list = await readList(kv, K.history, HistoryEntrySchema);
      const prev = list.find((h) => h.host === entry.host);
      const merged: HistoryEntry = prev
        ? {
            ...entry,
            accepted: entry.accepted || prev.accepted,
            watched: entry.watched || prev.watched,
          }
        : entry;
      await kv.set({
        [K.history]: [merged, ...list.filter((h) => h.host !== entry.host)].slice(0, MAX_HISTORY),
      });
    },
    async patchHistory(
      host: string,
      patch: Partial<Pick<HistoryEntry, "accepted" | "watched">>,
    ): Promise<void> {
      const list = await readList(kv, K.history, HistoryEntrySchema);
      await kv.set({ [K.history]: list.map((h) => (h.host === host ? { ...h, ...patch } : h)) });
    },
    async deleteHistory(host?: string): Promise<void> {
      if (host === undefined) return kv.remove([K.history]);
      const list = await readList(kv, K.history, HistoryEntrySchema);
      await kv.set({ [K.history]: list.filter((h) => h.host !== host) });
    },

    // ── analysis cache (LRU) ──
    async getCached(key: string): Promise<AnalysisResult | undefined> {
      const r = AnalysisResultSchema.safeParse(await kv.get(key));
      if (!r.success) return undefined;
      const index = await readList(kv, K.cacheIndex, z.string());
      await kv.set({ [K.cacheIndex]: [key, ...index.filter((k) => k !== key)] });
      return r.data;
    },
    async setCached(key: string, result: AnalysisResult): Promise<void> {
      const index = [
        key,
        ...(await readList(kv, K.cacheIndex, z.string())).filter((k) => k !== key),
      ];
      const evicted = index.slice(MAX_CACHE);
      await kv.set({ [key]: result, [K.cacheIndex]: index.slice(0, MAX_CACHE) });
      if (evicted.length) await kv.remove(evicted);
    },
    async clearCache(): Promise<void> {
      const index = await readList(kv, K.cacheIndex, z.string());
      await kv.remove([...index, K.cacheIndex]);
    },

    // ── reminders ──
    getReminders: () => readList(kv, K.reminders, ReminderSchema),
    async upsertReminder(r: Reminder): Promise<void> {
      const list = await readList(kv, K.reminders, ReminderSchema);
      const next = [r, ...list.filter((x) => x.id !== r.id)].sort((a, b) => a.when - b.when);
      await kv.set({ [K.reminders]: next });
    },
    async deleteReminder(id: string): Promise<void> {
      const list = await readList(kv, K.reminders, ReminderSchema);
      await kv.set({ [K.reminders]: list.filter((x) => x.id !== id) });
    },

    async replaceAll(d: {
      history: HistoryEntry[];
      reminders: Reminder[];
      changes: TermsChange[];
    }): Promise<void> {
      await kv.set({ [K.history]: d.history, [K.reminders]: d.reminders, [K.changes]: d.changes });
    },

    // ── changes ──
    getChanges: () => readList(kv, K.changes, TermsChangeSchema),
    async addChange(c: TermsChange): Promise<void> {
      const list = await readList(kv, K.changes, TermsChangeSchema);
      await kv.set({ [K.changes]: [c, ...list].slice(0, MAX_CHANGES) });
    },
    async markChangeRead(id: string): Promise<TermsChange | undefined> {
      const list = await readList(kv, K.changes, TermsChangeSchema);
      const hit = list.find((c) => c.id === id);
      await kv.set({ [K.changes]: list.map((c) => (c.id === id ? { ...c, read: true } : c)) });
      return hit;
    },
    async unreadChangeCount(): Promise<number> {
      return (await readList(kv, K.changes, TermsChangeSchema)).filter((c) => !c.read).length;
    },

    // ── watch index (origins) ──
    getWatchIndex: () => readList(kv, K.watchIndex, z.string()),
    async setWatchIndex(origins: string[]): Promise<void> {
      await kv.set({ [K.watchIndex]: [...new Set(origins)] });
    },

    // ── notifications deferred by quiet hours ──
    getPending: () => readList(kv, K.pending, NotificationRecordSchema),
    async setPending(list: NotificationRecord[]): Promise<void> {
      await kv.set({ [K.pending]: list });
    },

    // ── test builds: a log of raised notifications for e2e assertions ──
    getNotificationLog: () => readList(kv, K.notifications, NotificationRecordSchema),
    async logNotification(n: NotificationRecord): Promise<void> {
      const list = await readList(kv, K.notifications, NotificationRecordSchema);
      await kv.set({ [K.notifications]: [...list, n].slice(-50) });
    },
    async clearNotificationLog(): Promise<void> {
      await kv.remove([K.notifications]);
    },
  };
}

export type Store = ReturnType<typeof createStore>;

/** In-memory KV for tests (and a fallback if storage is unavailable). */
export function memoryKV(
  initial: Record<string, unknown> = {},
): KV & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = structuredClone(initial);
  return {
    data,
    get: (key) => Promise.resolve(data[key] === undefined ? undefined : structuredClone(data[key])),
    set: (values) => {
      for (const [k, v] of Object.entries(values)) data[k] = structuredClone(v);
      return Promise.resolve();
    },
    remove: (keys) => {
      for (const k of keys) Reflect.deleteProperty(data, k);
      return Promise.resolve();
    },
  };
}
