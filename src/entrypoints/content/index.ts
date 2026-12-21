// Content script: finds legal links and "I agree" controls, reports them to the
// background, shows the chip, and pauses risky "I agree" clicks (spec §4.1, §4.5, §4.6).
import { defineContentScript } from "wxt/utils/define-content-script";
import { listen, send } from "../../adapters/messaging";
import { scanPage, type AgreeControl } from "../../core/detect";
import { isCheckingClick, shouldGate } from "../../core/gate";
import {
  ANALYSIS_UPDATE,
  ANALYZE_TAB,
  CHIP_STATE,
  handle,
  OPEN_PANEL,
  PAGE_SCAN,
  RECORD_ACCEPTANCE,
  RESCAN,
} from "../../core/messages";
import { readContentSettings, SETTINGS_KEY } from "../../core/settings";
import type { ChipState, ContentSettings } from "../../core/types";
import { renderChip } from "./ui/chip";
import { h } from "./ui/dom";
import { renderGate } from "./ui/gate";
import { CSS } from "./ui/styles";

const RESCAN_QUIET_MS = 1200;
const PANEL_FALLBACK = "Click the Fineprint icon in your toolbar to see the full report.";

function isVisible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  const s = getComputedStyle(el);
  return s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
}

const report = (what: string) => (e: unknown) => {
  console.warn(`[fineprint] ${what}`, e);
};

export default defineContentScript({
  matches: ["http://*/*", "https://*/*"],
  runAt: "document_idle",
  allFrames: false,
  async main() {
    let settings: ContentSettings = readContentSettings(undefined);
    let chip: ChipState | null = null;
    let acknowledged = false;
    let agree: AgreeControl[] = [];
    let isLegalPage = false;
    let lastSignature = "";
    let dismissed = false;
    let expanded = false;
    let chipVisible: boolean | null = null;
    let gate: { el: HTMLElement; target: HTMLElement } | null = null;

    // ── shadow-DOM host ──
    let shadow: ShadowRoot | null = null;
    const ui = (): ShadowRoot => {
      if (shadow) return shadow;
      const host = document.createElement("fineprint-root");
      host.style.cssText = "all:initial;position:fixed;z-index:2147483646;";
      // Closed, so page scripts can't reach in and read or press our buttons. Test builds keep it
      // open because Playwright locators only pierce open shadow roots.
      shadow = host.attachShadow({ mode: __FP_TEST__ ? "open" : "closed" });
      shadow.append(h("style", {}, CSS));
      document.documentElement.append(host);
      return shadow;
    };

    const toast = (msg: string) => {
      const t = h("div", { class: "toast", role: "status" }, msg);
      ui().append(t);
      setTimeout(() => t.remove(), 4000);
    };

    const openPanel = () => {
      send(OPEN_PANEL, {}).then(
        (r) => {
          if (!r.ok) toast(PANEL_FALLBACK);
        },
        () => toast(PANEL_FALLBACK),
      );
    };
    const analyse = () => {
      send(ANALYZE_TAB, {}).catch(report("couldn't start the analysis"));
    };

    const setChipVisible = (visible: boolean) => {
      if (chipVisible === visible) return;
      chipVisible = visible;
      send(CHIP_STATE, { visible }).catch(report("couldn't report chip state"));
    };

    const drawChip = () => {
      const root = ui();
      root.querySelector(".chip")?.remove();
      const show = settings.showChip && !dismissed && (agree.length > 0 || isLegalPage);
      setChipVisible(show);
      if (!show) return;
      root.append(
        renderChip(
          chip,
          expanded,
          () => {
            expanded = !expanded;
            drawChip();
            (shadow?.querySelector(".main") as HTMLElement | null)?.focus();
          },
          {
            openPanel,
            analyse,
            dismiss: () => {
              dismissed = true;
              drawChip();
            },
          },
        ),
      );
    };

    // ── gate ──
    const closeGate = () => {
      gate?.el.remove();
      gate = null;
    };

    const drawGate = (target: HTMLElement) => {
      gate?.el.remove();
      const el = renderGate(chip, {
        accept: () => {
          acknowledged = true;
          closeGate();
          // Our listener now lets the click through, so the page sees a normal tick or submit.
          target.click();
          send(RECORD_ACCEPTANCE, {}).catch(report("couldn't record the acceptance"));
        },
        openPanel: () => {
          openPanel();
          closeGate();
        },
        analyse: () => {
          analyse();
          drawGate(target); // stays open and updates as the result arrives
        },
        cancel: closeGate,
      });
      ui().append(el);
      gate = { el, target };
      el.querySelector<HTMLButtonElement>(".cta")?.focus();
    };

    // Capture phase on document, so the page's own handlers never see a paused click (§4.5).
    document.addEventListener(
      "click",
      (e) => {
        if (!e.isTrusted || !(e.target instanceof Element)) return;
        const target = e.target;
        const label = target.closest("label");
        const hit = agree.find(
          (a) =>
            a.el === target ||
            a.el.contains(target) ||
            (a.kind === "checkbox" &&
              label !== null &&
              (label.contains(a.el) || (a.el.id !== "" && label.htmlFor === a.el.id))),
        );
        if (!hit) return;

        if (hit.kind === "checkbox") {
          const input = hit.el as HTMLInputElement;
          const isNativeInput = input instanceof HTMLInputElement;
          const checking = isCheckingClick({
            isNativeInput,
            targetIsInput: target === input,
            checked: isNativeInput && input.checked,
            ariaChecked: input.getAttribute("aria-checked"),
          });
          if (!checking) return;
        }

        if (shouldGate({ kind: hit.kind, settings, chip, acknowledged })) {
          e.preventDefault();
          e.stopImmediatePropagation();
          drawGate(hit.el as HTMLElement);
          return;
        }
        // Ticked with no pause needed: that's accepting too (PLAN decision 20).
        if (!acknowledged && chip?.status === "done" && hit.kind !== "button") {
          acknowledged = true;
          send(RECORD_ACCEPTANCE, {}).catch(report("couldn't record the acceptance"));
        }
      },
      true,
    );

    // ── scanning ──
    const scan = (): void => {
      const started = performance.now();
      const out = scanPage(document, location.href, isVisible, Date.now());
      agree = out.agree;
      isLegalPage = !!out.scan.currentPageDoc;
      if (__FP_TEST__)
        document.documentElement.dataset.fineprintScanMs = String(performance.now() - started);
      if (out.signature === lastSignature) return;
      lastSignature = out.signature;
      send(PAGE_SCAN, out.scan).catch(report("couldn't report the page scan"));
      drawChip();
    };

    listen("content", [
      handle(ANALYSIS_UPDATE, (msg) => {
        chip = msg.chip;
        acknowledged ||= !!msg.acknowledged;
        drawChip();
        if (gate) drawGate(gate.target);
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
    settings = readContentSettings(stored[SETTINGS_KEY]);
    chrome.storage.onChanged.addListener((changes, area) => {
      const change = changes[SETTINGS_KEY];
      if (area !== "local" || !change) return;
      settings = readContentSettings(change.newValue);
      drawChip();
    });

    scan();
    // Single-page apps swap in sign-up modals without navigating: rescan after 1.2 s of quiet.
    let timer: ReturnType<typeof setTimeout> | undefined;
    new MutationObserver((records) => {
      // Our own shadow host changing isn't a page change.
      if (
        records.every((r) =>
          (r.target instanceof Element ? r.target : r.target.parentElement)?.closest(
            "fineprint-root",
          ),
        )
      )
        return;
      clearTimeout(timer);
      timer = setTimeout(scan, RESCAN_QUIET_MS);
    }).observe(document.body, { childList: true, subtree: true });
  },
});
