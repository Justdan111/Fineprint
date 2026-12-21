// Toolbar badge (spec §4.6): ? detected, … working, ! high, count for medium, ✓ low.
// The global badge is the unread change count; per-tab badges override it on their tab.
import type { TabState } from "../../core/types";

const COLORS = {
  idle: "#5b6472",
  work: "#5b9cff",
  high: "#e5484d",
  medium: "#f5a524",
  low: "#30a46c",
};

export function badgeFor(t: TabState): { text: string; color: string } | null {
  const r = t.result;
  if (r?.status === "working") return { text: "…", color: COLORS.work };
  if (r?.status === "done") {
    if (r.verdict === "high") return { text: "!", color: COLORS.high };
    if (r.verdict === "medium") return { text: String(r.flags.length), color: COLORS.medium };
    return { text: "✓", color: COLORS.low };
  }
  if (t.scan && (t.scan.agreeCount > 0 || t.scan.currentPageDoc))
    return { text: "?", color: COLORS.idle };
  return null;
}

export async function updateBadge(tabId: number, t: TabState): Promise<void> {
  const b = badgeFor(t);
  try {
    if (!b) {
      // Empty per-tab text falls through to the global unread-changes badge.
      await chrome.action.setBadgeText({ tabId, text: "" });
      return;
    }
    await chrome.action.setBadgeText({ tabId, text: b.text });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: b.color });
  } catch {
    // The tab closed between the update and this call; nothing to badge.
  }
}

export async function setUnreadBadge(count: number): Promise<void> {
  await chrome.action.setBadgeText({ text: count > 0 ? String(count) : "" });
  await chrome.action.setBadgeBackgroundColor({ color: COLORS.high });
}
