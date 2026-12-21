// Export and import of user data (settings page). Pure, so merging is unit-tested.
import { formatIssues } from "./messages";
import { ExportBundleSchema } from "./schemas";
import { MAX_CHANGES, MAX_HISTORY } from "./storage";
import type { ExportBundle, HistoryEntry, Reminder, Settings, TermsChange } from "./types";

export interface UserData {
  settings: Settings;
  history: HistoryEntry[];
  reminders: Reminder[];
  changes: TermsChange[];
}

/** The API key never goes into an export file: those get emailed and synced around. */
export function buildExport(d: UserData, now: number): ExportBundle {
  return {
    app: "fineprint",
    exportedAt: now,
    version: 1,
    ...d,
    settings: { ...d.settings, apiKey: "" },
  };
}

export function parseImport(raw: unknown): ExportBundle {
  const r = ExportBundleSchema.safeParse(raw);
  if (!r.success)
    throw new Error(`this isn't a Fineprint export (${formatIssues(r.error.issues)})`);
  return r.data;
}

/** Imported items win on conflict; the current API key is kept when the file has none. */
export function mergeImport(current: UserData, b: ExportBundle): UserData {
  // Later entries win in a Map, so imported items go last.
  const byKey = <T>(items: T[], key: (t: T) => string) => [
    ...new Map(items.map((i) => [key(i), i])).values(),
  ];
  return {
    settings: { ...b.settings, apiKey: b.settings.apiKey || current.settings.apiKey },
    history: byKey([...current.history, ...b.history], (h) => h.host)
      .sort((a, c) => c.at - a.at)
      .slice(0, MAX_HISTORY),
    reminders: byKey([...current.reminders, ...b.reminders], (r) => r.id).sort(
      (a, c) => a.when - c.when,
    ),
    changes: byKey([...current.changes, ...b.changes], (c) => c.id)
      .sort((a, c) => c.detectedAt - a.detectedAt)
      .slice(0, MAX_CHANGES),
  };
}
