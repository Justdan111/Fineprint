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
