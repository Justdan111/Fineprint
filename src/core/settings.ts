import * as z from "zod/mini";
import { SettingsSchema } from "./schemas";
import type { Settings } from "./types";

export const SETTINGS_KEY = "settings";
export const SETTINGS_VERSION = 1;

export const DEFAULT_SETTINGS: Settings = {
  showChip: true,
  autoAnalyze: true,
  autoAi: true,
  gateCheckboxes: true,
  gateClickwrap: false,
  gateLevel: "medium",
  maxDocs: 4,
  aiEnabled: false,
  provider: "openrouter",
  apiKey: "",
  baseUrl: "",
  model: "",
  profile: "",
  concurrency: 2,
  watchFrequency: "daily",
  notifyOn: "any",
  highRiskNotify: false,
  weeklyDigest: false,
  schemaVersion: SETTINGS_VERSION,
};

/**
 * Turns whatever is in storage into valid Settings.
 *
 * Fields are validated one by one rather than as a whole object, so a single bad
 * value (say, from a hand-edited export) falls back to its default instead of
 * wiping the user's API key and profile along with it.
 *
 * v0 is the JS prototype's shape: the same field names minus the alert settings,
 * gateClickwrap and schemaVersion, so merging onto the defaults is the whole migration.
 */
export function migrateSettings(raw: unknown): Settings {
  const input: Record<string, unknown> =
    raw !== null && typeof raw === "object" ? { ...(raw as Record<string, unknown>) } : {};

  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  const shape = SettingsSchema.def.shape;
  for (const key of Object.keys(shape) as (keyof typeof shape)[]) {
    if (key === "schemaVersion" || !(key in input)) continue;
    const parsed = shape[key].safeParse(input[key]);
    if (parsed.success) out[key] = parsed.data;
  }
  out.schemaVersion = SETTINGS_VERSION;
  return SettingsSchema.parse(out);
}

/** Strict validation for settings coming from the UI or an import: reject rather than repair. */
export function validateSettings(
  raw: unknown,
): { ok: true; settings: Settings } | { ok: false; error: string } {
  const r = SettingsSchema.safeParse(raw);
  return r.success
    ? { ok: true, settings: r.data }
    : { ok: false, error: z.prettifyError(r.error) };
}
