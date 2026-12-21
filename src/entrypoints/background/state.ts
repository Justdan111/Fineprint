// Per-tab state, mirrored to chrome.storage.session because the service worker can
// be killed at any time (spec §6.2).
import { sessionKV } from "../../adapters/chromeStorage";
import { broadcast } from "../../adapters/messaging";
import { toChipState } from "../../core/chip";
import { ANALYSIS_UPDATE, STATE_UPDATE } from "../../core/messages";
import type { PublicTabState, TabState } from "../../core/types";
import { updateBadge } from "./badge";

/** Panels opened as a normal page (no tab of their own) analyse pasted URLs under this id. */
export const VIRTUAL_TAB = -1;

const tabs = new Map<number, TabState>();
/** In-flight loads, so concurrent getTab() calls share one object instead of racing to create two. */
const loading = new Map<number, Promise<TabState>>();
const key = (tabId: number) => `tab:${tabId}`;

function empty(): TabState {
  return { scan: null, result: null };
}

export function getTab(tabId: number): Promise<TabState> {
  const t = tabs.get(tabId);
  if (t) return Promise.resolve(t);
  let pending = loading.get(tabId);
  if (!pending) {
    pending = sessionKV.get(key(tabId)).then((saved) => {
      const state = tabs.get(tabId) ?? (saved as TabState | undefined) ?? empty();
      tabs.set(tabId, state);
      loading.delete(tabId);
      return state;
    });
    loading.set(tabId, pending);
  }
  return pending;
}

export async function saveTab(tabId: number): Promise<void> {
  const t = tabs.get(tabId);
  if (!t) return;
  await sessionKV.set({ [key(tabId)]: t }).catch((e: unknown) => {
    console.warn("[fineprint] couldn't save tab state", e);
  });
}

/** Clears in place: handlers still holding this tab's object must see the reset. */
export async function resetTab(tabId: number): Promise<void> {
  const t = await getTab(tabId);
  for (const k of Object.keys(t)) Reflect.deleteProperty(t, k);
  Object.assign(t, empty());
  await saveTab(tabId);
  await updateBadge(tabId, t);
}

export async function forgetTab(tabId: number): Promise<void> {
  tabs.delete(tabId);
  await sessionKV.remove([key(tabId)]);
}

export function publicState(t: TabState): PublicTabState {
  const s = t.scan;
  return {
    scan: s
      ? {
          ...s,
          currentPageDoc: s.currentPageDoc
            ? {
                url: s.currentPageDoc.url,
                title: s.currentPageDoc.title,
                chars: s.currentPageDoc.text.length,
              }
            : null,
        }
      : null,
    result: t.result,
  };
}

/** Saves, then pushes the state to the tab's chip, any open panel, and the badge. */
export async function publish(tabId: number): Promise<void> {
  const t = await getTab(tabId);
  await saveTab(tabId);
  const pushes: Promise<void>[] = [broadcast(STATE_UPDATE, { tabId, state: publicState(t) })];
  if (tabId !== VIRTUAL_TAB) {
    pushes.push(
      broadcast(
        ANALYSIS_UPDATE,
        { chip: toChipState(t.result), acknowledged: !!t.acknowledged },
        { tabId },
      ),
      updateBadge(tabId, t),
    );
  }
  await Promise.all(pushes);
}
