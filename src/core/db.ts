// IndexedDB ("fineprint" database, spec §6.2): large texts stay out of storage.local.
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { DocCache } from "./fetchDoc";
import type { LegalDoc, WatchedSite } from "./types";

interface FineprintDB extends DBSchema {
  docs: { key: string; value: LegalDoc };
  watched: { key: string; value: WatchedSite };
}

let dbPromise: Promise<IDBPDatabase<FineprintDB>> | null = null;

export function db(): Promise<IDBPDatabase<FineprintDB>> {
  dbPromise ??= openDB<FineprintDB>("fineprint", 1, {
    upgrade(d) {
      d.createObjectStore("docs", { keyPath: "url" });
      d.createObjectStore("watched", { keyPath: "origin" });
    },
  });
  return dbPromise;
}

export const idbDocCache: DocCache = {
  async get(url) {
    return (await db()).get("docs", url);
  },
  async put(doc) {
    await (await db()).put("docs", doc);
  },
};

export async function clearDocCache(): Promise<void> {
  await (await db()).clear("docs");
}

// ── watched sites (spec §4.7 A) ──

export async function getWatched(origin: string): Promise<WatchedSite | undefined> {
  return (await db()).get("watched", origin);
}

export async function listWatched(): Promise<WatchedSite[]> {
  return (await db()).getAll("watched");
}

export async function putWatched(sites: WatchedSite[]): Promise<void> {
  const tx = (await db()).transaction("watched", "readwrite");
  await Promise.all([...sites.map((s) => tx.store.put(s)), tx.done]);
}

export async function deleteWatched(origin?: string): Promise<void> {
  const d = await db();
  await (origin === undefined ? d.clear("watched") : d.delete("watched", origin));
}

/**
 * Writes the result of a watch check against what's stored *now*, in one transaction:
 * sites deleted during the check stay deleted, and documents added meanwhile are kept.
 * Returns the origins that were written.
 */
export async function commitChecked(
  before: WatchedSite[],
  after: WatchedSite[],
): Promise<Set<string>> {
  const tx = (await db()).transaction("watched", "readwrite");
  const written = new Set<string>();
  for (const checked of after) {
    const current = await tx.store.get(checked.origin);
    if (!current) continue;
    const old = before.find((b) => b.origin === checked.origin);
    const newUnread = checked.unreadChanges - (old?.unreadChanges ?? 0);
    const docs = current.docs.map((d) => checked.docs.find((c) => c.url === d.url) ?? d);
    const merged: WatchedSite = {
      ...current,
      docs,
      unreadChanges: current.unreadChanges + newUnread,
    };
    if (checked.lastCheckedAt !== undefined) merged.lastCheckedAt = checked.lastCheckedAt;
    await tx.store.put(merged);
    written.add(checked.origin);
  }
  await tx.done;
  return written;
}
