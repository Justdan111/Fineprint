import { runAnalysis, type AiReviewer } from "../../core/analyze";
import type { Settings } from "../../core/types";
import { textHash } from "../../core/util/hash";
import { fetchDeps, getDocument, store } from "./services";
import { sleep } from "../../core/util/pool";
import { maybeNotifyHighRisk } from "./alerts";
import { getTab, publish } from "./state";

const running = new Set<number>();

/** Returns the AI reviewer when AI is enabled, configured and wanted for this run. Filled in by M4. */
export type AiFactory = (s: Settings) => AiReviewer | undefined;
let aiFactory: AiFactory = () => undefined;
export function setAiFactory(f: AiFactory): void {
  aiFactory = f;
}

export async function analyzeTab(
  tabId: number,
  opts: { force?: boolean; ai?: boolean; confirmCost?: boolean } = {},
): Promise<void> {
  if (running.has(tabId)) return;
  const t = await getTab(tabId);
  const scan = t.scan;
  if (!scan) return;
  running.add(tabId);
  try {
    const settings = await store.getSettings();
    if (scan.currentPageDoc && !scan.currentPageDoc.hash) {
      scan.currentPageDoc.hash = await textHash(scan.currentPageDoc.text);
    }
    const ai = opts.ai === false ? undefined : aiFactory(settings);
    await runAnalysis(
      scan,
      {
        settings,
        getDocument: (target, force) => getDocument(target, fetchDeps, { force }),
        getCached: (k) => store.getCached(k),
        setCached: (k, r) => store.setCached(k, r),
        addHistory: (e) => store.addHistory({ ...e, accepted: !!t.acknowledged }),
        publish: async (r) => {
          const now = await getTab(tabId);
          // The user navigated away mid-analysis: this result belongs to the old page.
          if (now.scan?.pageUrl !== scan.pageUrl) return;
          now.result = r;
          await publish(tabId);
        },
        ...(ai ? { ai } : {}),
        now: () => Date.now(),
      },
      opts,
    );
  } finally {
    running.delete(tabId);
  }
  // Give the chip a moment to report whether it's showing before deciding to notify.
  void sleep(1500)
    .then(() => maybeNotifyHighRisk(tabId))
    .catch((e: unknown) => {
      console.warn("[fineprint] high-risk notification failed:", e);
    });
}
