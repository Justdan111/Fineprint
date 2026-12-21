// Content script: finds legal links and "I agree" controls, reports them to the
// background, and (M3) shows the chip and the before-you-agree gate.
import { defineContentScript } from "wxt/utils/define-content-script";
import { listen, send } from "../../adapters/messaging";
import { scanPage, type AgreeControl } from "../../core/detect";
import { ANALYSIS_UPDATE, handle, PAGE_SCAN, RESCAN } from "../../core/messages";
import { readContentSettings, SETTINGS_KEY } from "../../core/settings";
import type { ChipState, ContentSettings } from "../../core/types";

const RESCAN_QUIET_MS = 1200;

export interface PageState {
  settings: ContentSettings;
  chip: ChipState | null;
  acknowledged: boolean;
  agree: AgreeControl[];
  isLegalPage: boolean;
}

function isVisible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  const s = getComputedStyle(el);
  return s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
}

export default defineContentScript({
  matches: ["http://*/*", "https://*/*"],
  runAt: "document_idle",
  allFrames: false,
  async main() {
    const state: PageState = {
      settings: readContentSettings(undefined),
      chip: null,
      acknowledged: false,
      agree: [],
      isLegalPage: false,
    };
    let lastSignature = "";

    const scan = (): void => {
      const started = performance.now();
      const out = scanPage(document, location.href, isVisible, Date.now());
      state.agree = out.agree;
      state.isLegalPage = !!out.scan.currentPageDoc;
      if (__FP_TEST__)
        document.documentElement.dataset.fineprintScanMs = String(performance.now() - started);
      if (out.signature === lastSignature) return;
      lastSignature = out.signature;
      send(PAGE_SCAN, out.scan).catch((e: unknown) => {
        console.warn("[fineprint] couldn't report the page scan", e);
      });
    };

    listen("content", [
      handle(ANALYSIS_UPDATE, ({ chip, acknowledged }) => {
        state.chip = chip;
        state.acknowledged = !!acknowledged;
        return { ok: true };
      }),
      handle(RESCAN, () => {
        lastSignature = "";
        scan();
        return { ok: true };
      }),
    ]);

    // A single key, never get(null): that would pull every cached analysis in (spec §7.3).
    const stored = await chrome.storage.local.get(SETTINGS_KEY);
    state.settings = readContentSettings(stored[SETTINGS_KEY]);
    chrome.storage.onChanged.addListener((changes, area) => {
      const change = changes[SETTINGS_KEY];
      if (area === "local" && change) state.settings = readContentSettings(change.newValue);
    });

    scan();
    // Single-page apps swap in sign-up modals without navigating: rescan after 1.2 s of quiet.
    let timer: ReturnType<typeof setTimeout> | undefined;
    new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(scan, RESCAN_QUIET_MS);
    }).observe(document.body, { childList: true, subtree: true });
  },
});
