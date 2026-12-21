// The analysis pipeline (spec §5.3): docs → rules → partial publish → AI → merge → cache → history.
import { docLabel, pickDocs, type DocTarget } from "./pickDocs";
import { RULES_VERSION, runRulesOnDocs } from "./rules";
import { maxSeverity, scoreFlags } from "./score";
import type {
  AnalysisResult,
  DocStatus,
  Flag,
  HistoryEntry,
  LegalDoc,
  PageScan,
  Settings,
  Severity,
} from "./types";
import { sha256 } from "./util/hash";
import { hostOf } from "./util/url";
import { errorMessage } from "./messages";

/** Above this many characters in total, an AI run needs the user's go-ahead (§4.4 cost guard). */
export const COST_GUARD_CHARS = 300_000;
/** Rough chars-per-token for English legal text. */
const CHARS_PER_TOKEN = 4;

export interface AiOutput {
  flags: Flag[];
  good: string[];
  summary?: string;
  score?: number;
  verdict?: Severity;
  optOuts: string[];
  partialErrors: string[];
}

export interface AiReviewer {
  /** provider + model + profile: part of the cache key. */
  identity: string;
  run(docs: LegalDoc[], ruleFlags: Flag[], onProgress: (p: string) => void): Promise<AiOutput>;
}

export interface AnalyzeDeps {
  settings: Settings;
  getDocument: (target: DocTarget, force: boolean) => Promise<LegalDoc>;
  getCached: (key: string) => Promise<AnalysisResult | undefined>;
  setCached: (key: string, r: AnalysisResult) => Promise<void>;
  addHistory: (e: HistoryEntry) => Promise<void>;
  publish: (r: AnalysisResult) => Promise<void>;
  /** Present only when AI is enabled, configured and requested for this run. */
  ai?: AiReviewer;
  now: () => number;
}

export interface AnalyzeOptions {
  force?: boolean;
  confirmCost?: boolean;
  accepted?: boolean;
}

function base(scan: Pick<PageScan, "pageUrl" | "pageTitle">): AnalysisResult {
  return {
    status: "working",
    mode: "rules",
    flags: [],
    docs: [],
    score: 0,
    verdict: "low",
    good: [],
    optOuts: [],
    warnings: [],
    pageUrl: scan.pageUrl,
    pageTitle: scan.pageTitle,
  };
}

export async function analysisCacheKey(
  docs: LegalDoc[],
  ai: AiReviewer | undefined,
): Promise<string> {
  const mode = ai ? `ai|${ai.identity}` : "rules";
  return `analysis:${await sha256(`${docs.map((d) => d.text).join("\u0000")}|${mode}|r${RULES_VERSION}`)}`;
}

export async function runAnalysis(
  scan: PageScan,
  deps: AnalyzeDeps,
  opts: AnalyzeOptions = {},
): Promise<AnalysisResult> {
  const started = deps.now();
  let result = base(scan);
  const progress = async (p: string, patch: Partial<AnalysisResult> = {}) => {
    result = { ...result, ...patch, status: "working", progress: p };
    await deps.publish(result);
  };

  try {
    await progress("Finding the legal documents…");

    // 1. Collect documents.
    const docs: LegalDoc[] = [];
    const statuses: DocStatus[] = [];
    if (scan.currentPageDoc) {
      docs.push(scan.currentPageDoc);
      statuses.push({
        url: scan.currentPageDoc.url,
        title: scan.currentPageDoc.title,
        ok: true,
        chars: scan.currentPageDoc.text.length,
      });
    }
    const targets = pickDocs(scan, deps.settings.maxDocs);
    let i = 0;
    for (const t of targets) {
      await progress(`Reading document ${++i} of ${targets.length}…`, { docs: [...statuses] });
      try {
        const d = await deps.getDocument(t, !!opts.force);
        docs.push(d);
        statuses.push({ url: d.url, title: d.title, ok: true, chars: d.text.length });
      } catch (e) {
        statuses.push({
          url: t.url,
          ok: false,
          error: `Couldn't read the ${docLabel(t.type)}: ${errorMessage(e)}`,
        });
      }
    }
    if (!docs.length) {
      const reasons = statuses.map((s) => s.error).filter(Boolean);
      throw new Error(
        reasons.length
          ? `${reasons.join(". ")}. You can paste a link to the terms in the Fineprint panel.`
          : "No terms documents were found on this page. You can paste a link to the terms in the Fineprint panel.",
      );
    }

    // 2. Cost guard: a very large AI run waits for the user's go-ahead.
    let ai = deps.ai;
    const totalChars = docs.reduce((n, d) => n + d.text.length, 0);
    const warnings: string[] = [];
    let costEstimate: AnalysisResult["costEstimate"];
    if (ai && totalChars > COST_GUARD_CHARS && !opts.confirmCost) {
      costEstimate = { chars: totalChars, tokens: Math.round(totalChars / CHARS_PER_TOKEN) };
      warnings.push(
        `These documents are very long (about ${costEstimate.tokens.toLocaleString("en")} tokens). AI review was skipped until you confirm.`,
      );
      ai = undefined;
    }

    // 3. Saved result?
    const cacheKey = await analysisCacheKey(docs, ai);
    if (!opts.force) {
      const cached = await deps.getCached(cacheKey);
      if (cached) {
        result = {
          ...cached,
          docs: statuses,
          fromCache: true,
          pageUrl: scan.pageUrl,
          pageTitle: scan.pageTitle,
        };
        await deps.publish(result);
        return result;
      }
    }

    // 4. Offline rules: instant, published straight away so the chip and gate have something.
    const ruleFlags = runRulesOnDocs(docs);
    const rules = scoreFlags(ruleFlags);
    result = {
      ...result,
      status: ai ? "working" : "done",
      mode: "rules",
      flags: ruleFlags,
      docs: statuses,
      ...rules,
      warnings,
    };
    if (ai) result.progress = "Quick check done. The AI is reading for details…";
    else delete result.progress;
    if (costEstimate) result.costEstimate = costEstimate;
    await deps.publish(result);

    // 5. AI review.
    if (ai) {
      try {
        const out = await ai.run(docs, ruleFlags, (p) => void progress(p));
        const fallback = scoreFlags(out.flags);
        // The AI may raise the risk but never lower it below the offline check: injected
        // text in a document must not be able to switch the gate off (PLAN decision 22).
        const score = Math.max(out.score ?? fallback.score, rules.score);
        const verdict = maxSeverity(out.verdict ?? fallback.verdict, rules.verdict);
        result = {
          ...result,
          status: "done",
          mode: "ai",
          flags: out.flags,
          score,
          verdict,
          good: out.good,
          optOuts: out.optOuts,
          warnings: out.partialErrors.length
            ? [
                ...warnings,
                `${out.partialErrors.length} part(s) couldn't be analysed by the AI: ${out.partialErrors[0] ?? ""}`,
              ]
            : warnings,
        };
        if (out.summary) result.summary = out.summary;
      } catch (e) {
        result = {
          ...result,
          status: "done",
          warnings: [
            ...warnings,
            `AI review failed: ${errorMessage(e).replace(/\.$/, "")}. Showing the quick offline check only.`,
          ],
        };
      }
      delete result.progress;
    }

    result.analysedAt = deps.now();
    result.ms = deps.now() - started;
    // A run with failed AI is cached under the rules key, so the next run retries the AI.
    const finalKey =
      result.mode === "ai" || !ai ? cacheKey : await analysisCacheKey(docs, undefined);
    await deps.setCached(finalKey, result);
    await deps.addHistory({
      host: hostOf(scan.pageUrl),
      pageUrl: scan.pageUrl,
      title: scan.pageTitle || hostOf(scan.pageUrl),
      score: result.score,
      verdict: result.verdict,
      flags: result.flags.length,
      mode: result.mode,
      at: result.analysedAt,
      accepted: !!opts.accepted,
      watched: false,
      cacheKey: finalKey,
    });
    await deps.publish(result);
    return result;
  } catch (e) {
    result = { ...result, status: "error", error: errorMessage(e) };
    delete result.progress;
    await deps.publish(result);
    return result;
  }
}
