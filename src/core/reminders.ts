// Trial and renewal reminders (spec §4.7 B) and the notification texts for every alert.
import { docLabel } from "./pickDocs";
import type { DocType, HistoryEntry, NotificationRecord, Reminder, TermsChange } from "./types";
import { DAY_MS } from "./util/time";
import { hostOf } from "./util/url";

export const REMINDER_ALARM = "reminder:";
export const reminderAlarm = (id: string) => `${REMINDER_ALARM}${id}`;

export function siteName(origin: string): string {
  const host = hostOf(origin).replace(/^www\./, "");
  const name = host.split(".").slice(-2, -1)[0] ?? host;
  return host.startsWith("localhost") || /^\d/.test(host)
    ? host
    : name.charAt(0).toUpperCase() + name.slice(1);
}

function relativeDay(when: number, now: number): string {
  const startOf = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((startOf(when) - startOf(now)) / DAY_MS);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

/** "Your Acme free trial converts tomorrow. Cancel here: acme.com." */
export function reminderNotification(
  r: Reminder,
  now: number,
  periodEnd?: number,
): NotificationRecord {
  const name = siteName(r.origin);
  const when = relativeDay(periodEnd ?? r.when + DAY_MS, now);
  const what = /trial/i.test(r.title)
    ? "free trial converts"
    : /renew/i.test(r.title)
      ? "subscription renews"
      : "deadline is";
  return {
    id: `reminder:${r.id}`,
    kind: "reminder",
    title: `Fineprint reminder: ${name}`,
    message: `Your ${name} ${what} ${when}. ${r.note ? `${r.note} ` : ""}Manage it here: ${hostOf(r.origin)}`,
    at: now,
  };
}

/** "Snapcart updated its Terms. ⚠ Worse for you: new forced arbitration." */
export function changeNotification(
  c: TermsChange,
  siteTitle: string,
  type: DocType,
): NotificationRecord {
  const name = siteTitle || siteName(c.origin);
  const doc = docLabel(type);
  const lead =
    c.direction === "worse"
      ? "⚠ Worse for you: "
      : c.direction === "better"
        ? "Better for you: "
        : "";
  const detail =
    c.addedFlags.length && !c.notableChanges?.length
      ? `new ${c.addedFlags.map((f) => f.title.toLowerCase()).join(", ")}.`
      : c.summary;
  return {
    id: `change:${c.id}`,
    kind: "change",
    title: `${name} updated its ${doc}`,
    message: `${lead}${detail}`,
    at: c.detectedAt,
    direction: c.direction,
  };
}

export function highRiskNotification(
  tabId: number,
  host: string,
  flagCount: number,
  now: number,
): NotificationRecord {
  return {
    id: `high-risk:${tabId}`,
    kind: "high-risk",
    title: `High-risk terms on ${host}`,
    message: `Fineprint flagged ${flagCount} clauses before you agree. Click to see the report.`,
    at: now,
  };
}

export function digestNotification(
  d: { changes: TermsChange[]; reminders: Reminder[]; checked: HistoryEntry[] },
  now: number,
): NotificationRecord | null {
  const weekAgo = now - 7 * DAY_MS;
  const changes = d.changes.filter((c) => c.detectedAt >= weekAgo);
  const upcoming = d.reminders.filter(
    (r) => !r.done && r.when >= now && r.when <= now + 7 * DAY_MS,
  );
  const sites = d.checked.filter((h) => h.at >= weekAgo);
  if (!changes.length && !upcoming.length && !sites.length) return null;
  const parts = [
    changes.length &&
      `${changes.length} terms change${changes.length === 1 ? "" : "s"}${changes.some((c) => c.direction === "worse") ? " (some worse for you)" : ""}`,
    upcoming.length &&
      `${upcoming.length} reminder${upcoming.length === 1 ? "" : "s"} in the next 7 days`,
    sites.length && `${sites.length} new site${sites.length === 1 ? "" : "s"} checked`,
  ].filter(Boolean);
  return {
    id: `digest:${now}`,
    kind: "digest",
    title: "Your Fineprint week",
    message: `${parts.join(", ")}.`,
    at: now,
  };
}

/** "Snapcart Terms of Service" → "Snapcart"; falls back to the site's name. */
export function brandFrom(docTitles: string[], origin: string): string {
  for (const t of docTitles) {
    const brand = t
      .split(
        /\s*[|–—:-]\s*|\s+(?=(?:terms|privacy|user agreement|end[- ]user|eula|licen[cs]e|conditions|cookie|legal|subscription)\b)/i,
      )[0]
      ?.trim();
    if (brand && brand.length <= 40 && !/^(?:terms|privacy|legal)\b/i.test(brand)) return brand;
  }
  return siteName(origin);
}
