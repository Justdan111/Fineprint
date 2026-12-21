// Every type shared between entrypoints lives here. §6 of the spec is the contract;
// the Zod schemas in ./schemas.ts are checked against these at compile time, so a
// change here that isn't mirrored in a schema fails `pnpm typecheck`.

export type Severity = "high" | "medium" | "low";
export type Category =
  "Disputes" | "Your data" | "Your content" | "Money" | "Their power" | "Liability" | "Other";
export type DocType =
  "terms" | "eula" | "privacy" | "billing" | "usage" | "cookies" | "legal" | "current-page";

export interface LegalLink {
  url: string;
  text: string;
  type: DocType;
  /** Includes the +10 near-agree and +1 same-origin bonuses (§4.1). */
  weight: number;
  nearAgree: boolean;
}

export interface PageScan {
  pageUrl: string;
  pageTitle: string;
  links: LegalLink[];
  agreeCount: number;
  checkboxCount: number;
  clickwrapCount: number;
  currentPageDoc: LegalDoc | null;
  manualUrls: string[];
  at: number;
}

export interface LegalDoc {
  url: string;
  title: string;
  text: string;
  type: DocType;
  fetchedAt: number;
  /** Empty when sent from a content script: crypto.subtle is missing on plain-http pages, so the background fills it. */
  hash: string;
}

export interface Flag {
  /** Rule id, or ai-<hash> */
  id: string;
  source: "rules" | "ai";
  category: Category;
  severity: Severity;
  title: string;
  plain: string;
  longTerm?: string;
  action?: string;
  quote?: string;
  verified?: boolean;
  common?: boolean;
  extraMatches?: number;
  docUrl?: string;
  docTitle?: string;
  /** Money flags: auto-renew, trial, price change */
  remindable?: boolean;
  /** Parsed from "within 7 days" etc. */
  suggestedDays?: number;
}

export interface DocStatus {
  url: string;
  title?: string;
  ok: boolean;
  chars?: number;
  error?: string;
}

export type AnalysisStatus = "idle" | "working" | "done" | "error";
export type AnalysisMode = "rules" | "ai";

export interface AnalysisResult {
  status: AnalysisStatus;
  progress?: string;
  error?: string;
  mode: AnalysisMode;
  flags: Flag[];
  docs: DocStatus[];
  score: number;
  verdict: Severity;
  summary?: string;
  good: string[];
  optOuts: string[];
  warnings: string[];
  pageUrl?: string;
  pageTitle?: string;
  analysedAt?: number;
  ms?: number;
  fromCache?: boolean;
  /** Set when a manual AI run would exceed the cost guard and needs confirmation (§4.4). */
  costEstimate?: { chars: number; tokens: number };
}

export interface WatchedDocVersion {
  hash: string;
  fetchedAt: number;
  textGz: Blob;
  flags: Flag[];
}

export interface WatchedDoc {
  url: string;
  type: DocType;
  /** The page it was found on: re-checks judge redirects against it, as the first fetch did. */
  pageUrl?: string;
  /** Newest first, max 3. */
  versions: WatchedDocVersion[];
}

export interface WatchedSite {
  origin: string;
  title: string;
  acceptedAt?: number;
  watchedSince: number;
  docs: WatchedDoc[];
  lastCheckedAt?: number;
  unreadChanges: number;
}

/** What the panel sees of a watched site: no blobs, because they can't cross runtime messaging. */
export interface WatchedSiteSummary {
  origin: string;
  title: string;
  acceptedAt?: number;
  watchedSince: number;
  lastCheckedAt?: number;
  unreadChanges: number;
  docs: { url: string; type: DocType; versions: number; lastFetchedAt: number }[];
}

export type ChangeDirection = "worse" | "better" | "neutral" | "unknown";

export interface DiffPart {
  type: "added" | "removed" | "same";
  text: string;
}

export interface SeverityChange {
  id: string;
  from: Severity;
  to: Severity;
}

export interface TermsChange {
  id: string;
  origin: string;
  docUrl: string;
  detectedAt: number;
  direction: ChangeDirection;
  summary: string;
  addedFlags: Flag[];
  removedFlags: Flag[];
  severityChanges: SeverityChange[];
  diff: DiffPart[];
  read: boolean;
  /** Extra AI detail, when the AI diff review ran. */
  notableChanges?: string[];
}

export interface Reminder {
  id: string;
  origin: string;
  title: string;
  note?: string;
  when: number;
  flagId?: string;
  done: boolean;
}

export type ProviderId = "anthropic" | "openai" | "openrouter" | "ollama" | "custom";
export type WatchFrequency = "daily" | "weekly" | "off";

export interface QuietHours {
  /** "HH:MM", local time */
  start: string;
  end: string;
}

export interface Settings {
  showChip: boolean;
  autoAnalyze: boolean;
  autoAi: boolean;
  gateCheckboxes: boolean;
  gateClickwrap: boolean;
  gateLevel: Severity;
  maxDocs: number;
  aiEnabled: boolean;
  provider: ProviderId;
  apiKey: string;
  baseUrl: string;
  model: string;
  profile: string;
  concurrency: number;
  watchFrequency: WatchFrequency;
  notifyOn: "any" | "worse";
  highRiskNotify: boolean;
  weeklyDigest: boolean;
  quietHours?: QuietHours;
  schemaVersion: number;
}

// ── Beyond §6: types the protocol and storage need ──────────────────────

/** The settings the content script reads. Kept small: the content script has a 40 KB budget. */
export type ContentSettings = Pick<
  Settings,
  "showChip" | "gateCheckboxes" | "gateClickwrap" | "gateLevel"
>;

export interface ChipFlag {
  title: string;
  severity: Severity;
  plain: string;
  longTerm?: string;
}

/** What the chip and gate need from an AnalysisResult (sent instead of the full result to keep the content bundle small). */
export interface ChipState {
  status: AnalysisStatus;
  progress?: string;
  error?: string;
  mode: AnalysisMode;
  verdict: Severity;
  score: number;
  summary?: string;
  flagCount: number;
  highCount: number;
  /** Highest severity first, at most 4. */
  top: ChipFlag[];
}

export interface HistoryEntry {
  host: string;
  pageUrl: string;
  title: string;
  score: number;
  verdict: Severity;
  flags: number;
  mode: AnalysisMode;
  at: number;
  accepted: boolean;
  watched: boolean;
  /** Key of the cached analysis, so a history click opens the saved report. */
  cacheKey?: string;
}

/** Per-tab state kept in chrome.storage.session, because the service worker can be killed at any time. */
export interface TabState {
  scan: PageScan | null;
  result: AnalysisResult | null;
  /** The page's agree controls were acknowledged ("Accept anyway"), so don't pause again. */
  acknowledged?: boolean;
  chipVisible?: boolean;
  highRiskNotified?: boolean;
}

/** The scan as the panel sees it: the current-page text is replaced by its length. */
export interface PublicScan extends Omit<PageScan, "currentPageDoc"> {
  currentPageDoc: { url: string; title: string; chars: number } | null;
}

export interface PublicTabState {
  scan: PublicScan | null;
  result: AnalysisResult | null;
}

/** A notification the extension raised; recorded in test builds so e2e tests can read it. */
export interface NotificationRecord {
  id: string;
  kind: "change" | "reminder" | "high-risk" | "digest";
  title: string;
  message: string;
  at: number;
  direction?: ChangeDirection;
}

export interface ExportBundle {
  app: "fineprint";
  exportedAt: number;
  version: 1;
  settings: Settings;
  history: HistoryEntry[];
  reminders: Reminder[];
  changes: TermsChange[];
}

// ── AI response shapes (validated with Zod, see core/llm/schemas.ts) ─────

export interface AiFlagRaw {
  title: string;
  category: Category;
  severity: Severity;
  quote: string;
  plain: string;
  longTerm?: string;
  action?: string;
  common?: boolean;
}

export interface MapResponse {
  flags: AiFlagRaw[];
  good: string[];
}

export interface ReduceResponse {
  score: number;
  verdict: Severity;
  summary: string;
  optOuts: string[];
}

export interface DiffReviewResponse {
  direction: "worse" | "better" | "neutral";
  summary: string;
  notableChanges: string[];
}

// ── Offline rules ───────────────────────────────────────────────────────

export interface Rule {
  id: string;
  category: Exclude<Category, "Other">;
  severity: Severity;
  title: string;
  patterns: RegExp[];
  /** If any of these match the same sentence, it's skipped ("we do not sell"). */
  unless?: RegExp | RegExp[];
  plain: string;
  longTerm: string;
  action: string;
  /** Money flags that get a "Remind me" button. */
  remindable?: boolean;
  /** Test sentences: each rule has at least one of each (spec §10). */
  examples: { match: string[]; noMatch: string[] };
}
