import type { KV } from "../core/storage";

function kvFor(area: chrome.storage.StorageArea): KV {
  return {
    async get(key) {
      // One key at a time: never get(null), which drags every cached analysis into memory (spec §7.3).
      const r = await area.get(key);
      return r[key];
    },
    set: (values) => area.set(values),
    remove: (keys) => area.remove(keys),
  };
}

export const localKV: KV = kvFor(chrome.storage.local);
export const sessionKV: KV = kvFor(chrome.storage.session);
