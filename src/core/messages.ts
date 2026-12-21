// The message protocol (§6.1). Each message is one exported definition holding its
// name, destination, and request and response schemas. Senders call
// `send(PAGE_SCAN, payload)` and handlers register `handle(PAGE_SCAN, fn)`, both
// referencing the same constant, so the payload types can't drift apart, and the
// receiver validates every payload with Zod before a handler sees it.
//
// Definitions are separate exports (not one big object) so a bundle that only
// sends three messages, like the content script, tree-shakes the rest away.
import * as z from "zod/mini";
import { pure } from "./pure";
import {
  AnalysisResultSchema,
  ChipStateSchema,
  ExportBundleSchema,
  HistoryEntrySchema,
  NotificationRecordSchema,
  PageScanSchema,
  PublicTabStateSchema,
  ReminderSchema,
  TermsChangeSchema,
  WatchedSiteSummarySchema,
} from "./schemas";

export type Role = "background" | "content" | "panel" | "offscreen";

/** Port the side panel holds open (pinged every 20 s) to keep the service worker alive (spec §7.8). */
export const KEEPALIVE_PORT = "fineprint-keepalive";
/** chrome.storage.session key: the view a notification click wants the side panel to show. */
export const PANEL_VIEW_KEY = "panelView";

export interface MessageDef<Req, Res> {
  readonly type: string;
  readonly to: Role;
  readonly req: z.ZodMiniType<Req>;
  readonly res: z.ZodMiniType<Res>;
}

export type ReqOf<M> = M extends MessageDef<infer Req, unknown> ? Req : never;
export type ResOf<M> = M extends MessageDef<unknown, infer Res> ? Res : never;

function def<Req, Res>(
  type: string,
  to: Role,
  req: z.ZodMiniType<Req>,
  res: z.ZodMiniType<Res>,
): MessageDef<Req, Res> {
  return { type, to, req, res };
}

const Ok = z.object({ ok: z.boolean(), error: z.optional(z.string()) });
export type OkReply = z.infer<typeof Ok>;
const Empty = z.object({});
const TabIdOpt = z.object({ tabId: z.optional(z.number()) });

// ── content / panel / options → background ──────────────────────────────

export const PAGE_SCAN = /* @__PURE__ */ def("PAGE_SCAN", "background", PageScanSchema, Ok);

export const ANALYZE_TAB = /* @__PURE__ */ def(
  "ANALYZE_TAB",
  "background",
  z.object({
    tabId: z.optional(z.number()),
    force: z.optional(z.boolean()),
    ai: z.optional(z.boolean()),
    /** The user accepted the cost-guard estimate for a very large AI run. */
    confirmCost: z.optional(z.boolean()),
  }),
  Ok,
);

export const ADD_URL = /* @__PURE__ */ def(
  "ADD_URL",
  "background",
  pure(() => z.object({ tabId: z.number(), url: z.string().check(z.regex(/^https?:\/\//i)) })),
  Ok,
);

/** The handler calls sidePanel.open() before its first await: it has to run inside the click's user gesture. */
export const OPEN_PANEL = /* @__PURE__ */ def("OPEN_PANEL", "background", Empty, Ok);

export const GET_STATE = /* @__PURE__ */ def(
  "GET_STATE",
  "background",
  z.object({ tabId: z.number() }),
  PublicTabStateSchema,
);

export const RECORD_ACCEPTANCE = /* @__PURE__ */ def(
  "RECORD_ACCEPTANCE",
  "background",
  TabIdOpt,
  Ok,
);

export const WATCH_SITE = /* @__PURE__ */ def(
  "WATCH_SITE",
  "background",
  z.object({ origin: z.string(), tabId: z.optional(z.number()) }),
  Ok,
);
export const UNWATCH_SITE = /* @__PURE__ */ def(
  "UNWATCH_SITE",
  "background",
  z.object({ origin: z.string() }),
  Ok,
);

export const CHECK_NOW = /* @__PURE__ */ def(
  "CHECK_NOW",
  "background",
  z.object({ origin: z.optional(z.string()) }),
  z.object({ checked: z.number(), changed: z.number(), errors: z.array(z.string()) }),
);

export const GET_CHANGES = /* @__PURE__ */ def(
  "GET_CHANGES",
  "background",
  Empty,
  z.object({ changes: z.array(TermsChangeSchema), watched: z.array(WatchedSiteSummarySchema) }),
);
export const MARK_CHANGE_READ = /* @__PURE__ */ def(
  "MARK_CHANGE_READ",
  "background",
  z.object({ id: z.string() }),
  Ok,
);

/** Creates, or updates when the id already exists. */
export const CREATE_REMINDER = /* @__PURE__ */ def(
  "CREATE_REMINDER",
  "background",
  ReminderSchema,
  Ok,
);
export const DELETE_REMINDER = /* @__PURE__ */ def(
  "DELETE_REMINDER",
  "background",
  z.object({ id: z.string() }),
  Ok,
);
export const GET_REMINDERS = /* @__PURE__ */ def(
  "GET_REMINDERS",
  "background",
  Empty,
  z.array(ReminderSchema),
);

/** Settings are validated by the receiver with the strict schema; typed as unknown here so a bad form value is reported, not crashed on. */
export const TEST_AI = /* @__PURE__ */ def(
  "TEST_AI",
  "background",
  z.object({ settings: z.unknown() }),
  Ok,
);

/** Not in §6.1: lets the background know when the chip is hidden, for the high-risk notification (§4.7 C). */
export const CHIP_STATE = /* @__PURE__ */ def(
  "CHIP_STATE",
  "background",
  z.object({ visible: z.boolean() }),
  Ok,
);

export const GET_HISTORY = /* @__PURE__ */ def(
  "GET_HISTORY",
  "background",
  Empty,
  z.array(HistoryEntrySchema),
);
export const DELETE_HISTORY = /* @__PURE__ */ def(
  "DELETE_HISTORY",
  "background",
  z.object({ host: z.optional(z.string()) }),
  Ok,
);
export const OPEN_SAVED = /* @__PURE__ */ def(
  "OPEN_SAVED",
  "background",
  z.object({ cacheKey: z.string() }),
  z.nullable(AnalysisResultSchema),
);

export const CLEAR_DATA = /* @__PURE__ */ def(
  "CLEAR_DATA",
  "background",
  z.object({ what: z.enum(["cache", "all"]) }),
  Ok,
);
export const EXPORT_DATA = /* @__PURE__ */ def(
  "EXPORT_DATA",
  "background",
  Empty,
  ExportBundleSchema,
);
export const IMPORT_DATA = /* @__PURE__ */ def(
  "IMPORT_DATA",
  "background",
  z.object({ bundle: z.unknown() }),
  Ok,
);

/** Test builds only: e2e tests can't see system notifications or wait for real alarms. */
export const TEST_HOOK = /* @__PURE__ */ def(
  "TEST_HOOK",
  "background",
  z.object({
    action: z.enum(["notifications", "clear", "alarms", "fire-alarm", "set-online"]),
    name: z.optional(z.string()),
    online: z.optional(z.boolean()),
  }),
  z.object({
    notifications: z.array(NotificationRecordSchema),
    alarms: z.array(z.object({ name: z.string(), scheduledTime: z.number() })),
  }),
);

// ── background → content ────────────────────────────────────────────────

export const ANALYSIS_UPDATE = /* @__PURE__ */ def(
  "ANALYSIS_UPDATE",
  "content",
  z.object({ chip: z.nullable(ChipStateSchema), acknowledged: z.optional(z.boolean()) }),
  Ok,
);
export const RESCAN = /* @__PURE__ */ def("RESCAN", "content", Empty, Ok);

// ── background → panel (broadcast) ──────────────────────────────────────

export const STATE_UPDATE = /* @__PURE__ */ def(
  "STATE_UPDATE",
  "panel",
  z.object({ tabId: z.number(), state: PublicTabStateSchema }),
  Ok,
);
/** Tells open panels to re-fetch changes, reminders and history. */
export const DATA_CHANGED = /* @__PURE__ */ def(
  "DATA_CHANGED",
  "panel",
  z.object({ what: z.enum(["changes", "reminders", "history"]) }),
  Ok,
);

// ── background → offscreen ──────────────────────────────────────────────

const Parsed = z.object({ title: z.string(), text: z.string() });
export const PARSE_HTML = /* @__PURE__ */ def(
  "PARSE_HTML",
  "offscreen",
  z.object({ html: z.string(), url: z.string() }),
  Parsed,
);
/** Bytes travel as base64: runtime messages are JSON-serialised, so a Uint8Array wouldn't survive. */
export const PARSE_PDF = /* @__PURE__ */ def(
  "PARSE_PDF",
  "offscreen",
  z.object({ base64: z.string(), url: z.string() }),
  Parsed,
);

// ── Envelope and dispatch (pure, no chrome.*) ───────────────────────────

export interface Envelope {
  __fp: 1;
  type: string;
  to: Role;
  payload: unknown;
}

export type Reply<T> = { ok: true; data: T } | { ok: false; error: string };

export interface SenderInfo {
  tabId?: number;
  url?: string;
  /** True when the message came from one of our own extension pages rather than a content script. */
  fromExtensionPage: boolean;
}

export interface BoundHandler {
  readonly def: MessageDef<unknown, unknown>;
  readonly fn: (req: unknown, sender: SenderInfo) => unknown;
}

export function handle<Req, Res>(
  m: MessageDef<Req, Res>,
  fn: (req: Req, sender: SenderInfo) => Res | Promise<Res>,
): BoundHandler {
  // The erasure is safe because dispatch() only calls fn with a payload that m.req parsed.
  return { def: m, fn: fn as BoundHandler["fn"] };
}

export function envelope<Req>(m: MessageDef<Req, unknown>, payload: Req): Envelope {
  return { __fp: 1, type: m.type, to: m.to, payload };
}

export function isEnvelope(x: unknown): x is Envelope {
  return (
    typeof x === "object" &&
    x !== null &&
    (x as { __fp?: unknown }).__fp === 1 &&
    typeof (x as { type?: unknown }).type === "string"
  );
}

/**
 * Routes one incoming message. Returns null when the message isn't for this role
 * (so the chrome listener must not answer, leaving it to the right receiver).
 * The handler is called synchronously, which keeps sidePanel.open() inside the
 * user gesture for OPEN_PANEL.
 */
export function dispatch(
  handlers: Map<string, BoundHandler>,
  role: Role,
  msg: unknown,
  sender: SenderInfo,
): Promise<Reply<unknown>> | null {
  if (!isEnvelope(msg) || msg.to !== role) return null;
  const h = handlers.get(msg.type);
  if (!h) return null;
  const parsed = h.def.req.safeParse(msg.payload);
  if (!parsed.success) {
    return Promise.resolve({
      ok: false,
      error: `Invalid ${msg.type} message: ${formatIssues(parsed.error.issues)}`,
    });
  }
  try {
    return Promise.resolve(h.fn(parsed.data, sender)).then(
      (data): Reply<unknown> => ({ ok: true, data }),
      (e: unknown): Reply<unknown> => ({ ok: false, error: errorMessage(e) }),
    );
  } catch (e) {
    return Promise.resolve({ ok: false, error: errorMessage(e) });
  }
}

export function handlerMap(handlers: BoundHandler[]): Map<string, BoundHandler> {
  return new Map(handlers.map((h) => [h.def.type, h]));
}

/** Unwraps a reply on the sender side and validates the response against the schema. */
export function unwrapReply<Res>(m: MessageDef<unknown, Res>, raw: unknown): Res {
  if (raw === undefined) throw new Error(`No reply to ${m.type}`);
  const reply = raw as Reply<unknown>;
  if (!reply.ok) throw new Error(reply.error);
  const parsed = m.res.safeParse(reply.data);
  if (!parsed.success) {
    throw new Error(`Invalid ${m.type} reply: ${formatIssues(parsed.error.issues)}`);
  }
  return parsed.data;
}

/**
 * "links.0.url: Invalid input". Hand-rolled rather than z.prettifyError, which
 * costs about a kilobyte in the content-script bundle.
 */
export function formatIssues(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): string {
  return issues
    .slice(0, 3)
    .map((i) => (i.path.length ? `${i.path.map(String).join(".")}: ${i.message}` : i.message))
    .join("; ");
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  return typeof e === "string" ? e : "Unknown error";
}
