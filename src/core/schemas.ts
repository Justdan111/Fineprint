// Zod schemas for everything that crosses a trust or process boundary: stored data,
// runtime messages and (in core/llm/schemas.ts) model output.
// `zod/mini` instead of classic `zod` because the content script imports some of
// these, and mini tree-shakes down to what's used (the content script has a 40 KB budget).
import * as z from "zod/mini";
import { pure } from "./pure";
import type {
  AnalysisResult,
  ChipFlag,
  ChipState,
  ContentSettings,
  Category,
  DiffPart,
  DocStatus,
  DocType,
  ExportBundle,
  Flag,
  HistoryEntry,
  LegalDoc,
  LegalLink,
  NotificationRecord,
  PageScan,
  PublicScan,
  PublicTabState,
  Reminder,
  Settings,
  Severity,
  TermsChange,
  WatchedSiteSummary,
} from "./types";

export const SEVERITIES = ["high", "medium", "low"] as const;
export const CATEGORIES = [
  "Disputes",
  "Your data",
  "Your content",
  "Money",
  "Their power",
  "Liability",
  "Other",
] as const;
export const DOC_TYPES = [
  "terms",
  "eula",
  "privacy",
  "billing",
  "usage",
  "cookies",
  "legal",
  "current-page",
] as const;
export const PROVIDERS = ["anthropic", "openai", "openrouter", "ollama", "custom"] as const;

export const SeveritySchema = z.enum(SEVERITIES);
export const CategorySchema = z.enum(CATEGORIES);
export const DocTypeSchema = z.enum(DOC_TYPES);

export const LegalLinkSchema = z.object({
  url: z.string(),
  text: z.string(),
  type: DocTypeSchema,
  weight: z.number(),
  nearAgree: z.boolean(),
});

export const LegalDocSchema = z.object({
  url: z.string(),
  title: z.string(),
  text: z.string(),
  type: DocTypeSchema,
  fetchedAt: z.number(),
  hash: z.string(),
});

export const PageScanSchema = z.object({
  pageUrl: z.string(),
  pageTitle: z.string(),
  links: z.array(LegalLinkSchema),
  agreeCount: z.number(),
  checkboxCount: z.number(),
  clickwrapCount: z.number(),
  currentPageDoc: z.nullable(LegalDocSchema),
  manualUrls: z.array(z.string()),
  at: z.number(),
});

export const PublicScanSchema = z.object({
  pageUrl: z.string(),
  pageTitle: z.string(),
  links: z.array(LegalLinkSchema),
  agreeCount: z.number(),
  checkboxCount: z.number(),
  clickwrapCount: z.number(),
  currentPageDoc: z.nullable(z.object({ url: z.string(), title: z.string(), chars: z.number() })),
  manualUrls: z.array(z.string()),
  at: z.number(),
});

export const FlagSchema = z.object({
  id: z.string(),
  source: z.enum(["rules", "ai"]),
  category: CategorySchema,
  severity: SeveritySchema,
  title: z.string(),
  plain: z.string(),
  longTerm: z.optional(z.string()),
  action: z.optional(z.string()),
  quote: z.optional(z.string()),
  verified: z.optional(z.boolean()),
  common: z.optional(z.boolean()),
  extraMatches: z.optional(z.number()),
  docUrl: z.optional(z.string()),
  docTitle: z.optional(z.string()),
  remindable: z.optional(z.boolean()),
  suggestedDays: z.optional(z.number()),
});

export const DocStatusSchema = z.object({
  url: z.string(),
  title: z.optional(z.string()),
  ok: z.boolean(),
  chars: z.optional(z.number()),
  error: z.optional(z.string()),
});

export const AnalysisResultSchema = z.object({
  status: z.enum(["idle", "working", "done", "error"]),
  progress: z.optional(z.string()),
  error: z.optional(z.string()),
  mode: z.enum(["rules", "ai"]),
  flags: z.array(FlagSchema),
  docs: z.array(DocStatusSchema),
  score: z.number(),
  verdict: SeveritySchema,
  summary: z.optional(z.string()),
  good: z.array(z.string()),
  optOuts: z.array(z.string()),
  warnings: z.array(z.string()),
  pageUrl: z.optional(z.string()),
  pageTitle: z.optional(z.string()),
  analysedAt: z.optional(z.number()),
  ms: z.optional(z.number()),
  fromCache: z.optional(z.boolean()),
  costEstimate: z.optional(z.object({ chars: z.number(), tokens: z.number() })),
});

export const PublicTabStateSchema = z.object({
  scan: z.nullable(PublicScanSchema),
  result: z.nullable(AnalysisResultSchema),
});

export const DiffPartSchema = z.object({
  type: z.enum(["added", "removed", "same"]),
  text: z.string(),
});

export const TermsChangeSchema = z.object({
  id: z.string(),
  origin: z.string(),
  docUrl: z.string(),
  detectedAt: z.number(),
  direction: z.enum(["worse", "better", "neutral", "unknown"]),
  summary: z.string(),
  addedFlags: z.array(FlagSchema),
  removedFlags: z.array(FlagSchema),
  severityChanges: z.array(z.object({ id: z.string(), from: SeveritySchema, to: SeveritySchema })),
  diff: z.array(DiffPartSchema),
  read: z.boolean(),
  notableChanges: z.optional(z.array(z.string())),
});

export const ReminderSchema = z.object({
  id: z.string(),
  origin: z.string(),
  title: z.string(),
  note: z.optional(z.string()),
  when: z.number(),
  flagId: z.optional(z.string()),
  done: z.boolean(),
});

export const HistoryEntrySchema = z.object({
  host: z.string(),
  pageUrl: z.string(),
  title: z.string(),
  score: z.number(),
  verdict: SeveritySchema,
  flags: z.number(),
  mode: z.enum(["rules", "ai"]),
  at: z.number(),
  accepted: z.boolean(),
  watched: z.boolean(),
  cacheKey: z.optional(z.string()),
});

export const WatchedSiteSummarySchema = z.object({
  origin: z.string(),
  title: z.string(),
  acceptedAt: z.optional(z.number()),
  watchedSince: z.number(),
  lastCheckedAt: z.optional(z.number()),
  unreadChanges: z.number(),
  docs: z.array(
    z.object({
      url: z.string(),
      type: DocTypeSchema,
      versions: z.number(),
      lastFetchedAt: z.number(),
    }),
  ),
});

export const NotificationRecordSchema = z.object({
  id: z.string(),
  kind: z.enum(["change", "reminder", "high-risk", "digest"]),
  title: z.string(),
  message: z.string(),
  at: z.number(),
  direction: z.optional(z.enum(["worse", "better", "neutral", "unknown"])),
});

export const ChipFlagSchema = z.object({
  title: z.string(),
  severity: SeveritySchema,
  plain: z.string(),
  longTerm: z.optional(z.string()),
});

export const ChipStateSchema = z.object({
  status: z.enum(["idle", "working", "done", "error"]),
  progress: z.optional(z.string()),
  error: z.optional(z.string()),
  mode: z.enum(["rules", "ai"]),
  verdict: SeveritySchema,
  score: z.number(),
  summary: z.optional(z.string()),
  flagCount: z.number(),
  highCount: z.number(),
  top: z.array(ChipFlagSchema),
});

const HHMM = pure(() => z.string().check(z.regex(/^([01]\d|2[0-3]):[0-5]\d$/)));

export const ContentSettingsSchema = z.object({
  showChip: z.boolean(),
  gateCheckboxes: z.boolean(),
  gateClickwrap: z.boolean(),
  gateLevel: SeveritySchema,
});

/** Extends the content-script subset, so the two can't drift. */
export const SettingsSchema = pure(() =>
  z.extend(ContentSettingsSchema, {
    autoAnalyze: z.boolean(),
    autoAi: z.boolean(),
    maxDocs: z.number().check(z.int(), z.minimum(1), z.maximum(8)),
    aiEnabled: z.boolean(),
    provider: z.enum(PROVIDERS),
    apiKey: z.string(),
    baseUrl: z.string(),
    model: z.string(),
    profile: z.string().check(z.maxLength(1000)),
    concurrency: z.number().check(z.int(), z.minimum(1), z.maximum(4)),
    watchFrequency: z.enum(["daily", "weekly", "off"]),
    notifyOn: z.enum(["any", "worse"]),
    highRiskNotify: z.boolean(),
    weeklyDigest: z.boolean(),
    quietHours: z.optional(z.object({ start: HHMM, end: HHMM })),
    schemaVersion: z.number(),
  }),
);

export const ExportBundleSchema = z.object({
  app: z.literal("fineprint"),
  exportedAt: z.number(),
  version: z.literal(1),
  settings: SettingsSchema,
  history: z.array(HistoryEntrySchema),
  reminders: z.array(ReminderSchema),
  changes: z.array(TermsChangeSchema),
});

// ── Compile-time drift guards ───────────────────────────────────────────
// If a §6 type in types.ts and its schema disagree in either direction, one of these
// lines stops compiling.
// The generic-function trick is the standard exact type-equality check; T is meant to appear once.
/* eslint-disable @typescript-eslint/no-unnecessary-type-parameters */
export type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
/* eslint-enable @typescript-eslint/no-unnecessary-type-parameters */
export type Assert<T extends true> = T;

export type _DriftGuards = [
  Assert<Equals<z.infer<typeof SeveritySchema>, Severity>>,
  Assert<Equals<z.infer<typeof CategorySchema>, Category>>,
  Assert<Equals<z.infer<typeof DocTypeSchema>, DocType>>,
  Assert<Equals<z.infer<typeof LegalLinkSchema>, LegalLink>>,
  Assert<Equals<z.infer<typeof LegalDocSchema>, LegalDoc>>,
  Assert<Equals<z.infer<typeof PageScanSchema>, PageScan>>,
  Assert<Equals<z.infer<typeof PublicScanSchema>, PublicScan>>,
  Assert<Equals<z.infer<typeof FlagSchema>, Flag>>,
  Assert<Equals<z.infer<typeof DocStatusSchema>, DocStatus>>,
  Assert<Equals<z.infer<typeof AnalysisResultSchema>, AnalysisResult>>,
  Assert<Equals<z.infer<typeof PublicTabStateSchema>, PublicTabState>>,
  Assert<Equals<z.infer<typeof DiffPartSchema>, DiffPart>>,
  Assert<Equals<z.infer<typeof TermsChangeSchema>, TermsChange>>,
  Assert<Equals<z.infer<typeof ReminderSchema>, Reminder>>,
  Assert<Equals<z.infer<typeof HistoryEntrySchema>, HistoryEntry>>,
  Assert<Equals<z.infer<typeof WatchedSiteSummarySchema>, WatchedSiteSummary>>,
  Assert<Equals<z.infer<typeof NotificationRecordSchema>, NotificationRecord>>,
  Assert<Equals<z.infer<typeof SettingsSchema>, Settings>>,
  Assert<Equals<z.infer<typeof ContentSettingsSchema>, ContentSettings>>,
  Assert<Equals<z.infer<typeof ChipFlagSchema>, ChipFlag>>,
  Assert<Equals<z.infer<typeof ChipStateSchema>, ChipState>>,
  Assert<Equals<z.infer<typeof ExportBundleSchema>, ExportBundle>>,
];
