import type { QuietHours } from "../types";

export const DAY_MS = 24 * 60 * 60 * 1000;

function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Quiet hours may wrap past midnight (22:00–07:00). */
export function inQuietHours(q: QuietHours | undefined, at: Date): boolean {
  if (!q) return false;
  const now = at.getHours() * 60 + at.getMinutes();
  const start = minutesOf(q.start);
  const end = minutesOf(q.end);
  if (start === end) return false;
  return start < end ? now >= start && now < end : now >= start || now < end;
}

/** The next moment quiet hours end, for delivering deferred notifications. */
export function quietHoursEnd(q: QuietHours, at: Date): number {
  const end = new Date(at);
  const mins = minutesOf(q.end);
  end.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
  if (end.getTime() <= at.getTime()) end.setTime(end.getTime() + DAY_MS);
  return end.getTime();
}

/** Default reminder time: one day before the period ends (§3 S6), otherwise a week from now. */
export function defaultReminderTime(now: number, suggestedDays: number | undefined): number {
  if (suggestedDays === undefined) return now + 7 * DAY_MS;
  return now + Math.max(1, suggestedDays - 1) * DAY_MS;
}

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
