// JS-rendered legal pages: open in an inactive tab, wait for load + 1.5 s, extract, close (spec §4.2).
import type { Extracted } from "../core/extract";
import { sleep } from "../core/util/pool";

const LOAD_TIMEOUT = 15_000;
const RENDER_GRACE = 1_500;

/** Tabs we opened. Their content-script scans are ignored, or they'd trigger analyses in a loop (spec §7.4). */
export const helperTabs = new Set<number>();

function waitForComplete(tabId: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, LOAD_TIMEOUT);
    function done() {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }
    function listener(id: number, info: chrome.tabs.OnUpdatedInfo) {
      if (id === tabId && info.status === "complete") done();
    }
    chrome.tabs.onUpdated.addListener(listener);
  });
}

export async function renderInTab(url: string): Promise<Extracted> {
  const tab = await chrome.tabs.create({ url, active: false });
  if (tab.id === undefined) throw new Error("couldn't open a helper tab");
  const tabId = tab.id;
  helperTabs.add(tabId);
  try {
    await waitForComplete(tabId);
    await sleep(RENDER_GRACE);
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      files: ["extractor.js"],
    });
    const r = res?.result as Partial<Extracted> | undefined;
    if (typeof r?.text !== "string") throw new Error("couldn't read the rendered page");
    return { title: typeof r.title === "string" ? r.title : "", text: r.text };
  } finally {
    // Removed from the set a moment after closing, so a late scan from the dying tab is still ignored.
    await chrome.tabs.remove(tabId).catch(() => undefined);
    setTimeout(() => helperTabs.delete(tabId), 2_000);
  }
}
