// The AI review (spec §4.4): map each chunk to flags, verify quotes, merge with rule
// flags, then reduce to a score and summary. Pure apart from the injected fetch.
import type * as z from "zod/mini";
import type { AiOutput, AiReviewer } from "../analyze";
import { errorMessage } from "../messages";
import { SEVERITY_RANK } from "../score";
import type { AiFlagRaw, Flag, LegalDoc, Settings } from "../types";
import { normalizeForMatch, sha256 } from "../util/hash";
import { pool } from "../util/pool";
import { chunkText } from "./chunk";
import { parseWith } from "./parse";
import {
  FIX_JSON,
  MAP_SYSTEM,
  mapPrompt,
  REDUCE_SYSTEM,
  reducePrompt,
  TEST_SYSTEM,
} from "./prompts";
import { aiConfigProblem, effectiveModel } from "./providerInfo";
import { callLLM, type ChatMessage, type FetchFn } from "./providers";
import { MapResponseSchema, ReduceResponseSchema } from "./schemas";

const MAP_TOKENS = 4000;
const REDUCE_TOKENS = 1000;
export const QUOTE_CHECK_CHARS = 120;

/** Asks for JSON and validates it; on a bad reply, asks once more to fix it (spec §4.4). */
export async function askJson<S extends z.ZodMiniType>(
  s: Settings,
  fetchFn: FetchFn,
  system: string,
  user: string,
  schema: S,
  maxTokens: number,
): Promise<z.output<S>> {
  const messages: ChatMessage[] = [{ role: "user", content: user }];
  const first = await callLLM(s, { system, messages, maxTokens }, fetchFn);
  try {
    return parseWith(schema, first);
  } catch (e) {
    const retry = await callLLM(
      s,
      {
        system,
        messages: [
          ...messages,
          { role: "assistant", content: first },
          { role: "user", content: `${FIX_JSON} (${errorMessage(e)})` },
        ],
        maxTokens,
      },
      fetchFn,
    );
    return parseWith(schema, retry);
  }
}

/** Verified when the normalised chunk contains the first 120 normalised characters of the quote. */
export function verifyQuote(quote: string, normalisedChunk: string): boolean {
  const q = normalizeForMatch(quote).slice(0, QUOTE_CHECK_CHARS).trim();
  return q.length > 0 && normalisedChunk.includes(q);
}

export function mergeKey(f: Pick<Flag, "category" | "title">): string {
  return `${f.category}|${normalizeForMatch(f.title).split(" ").slice(0, 3).join(" ")}`;
}

/** Deduplicates AI flags: highest severity wins, then a verified quote over an unverified one. */
export function mergeAiFlags(flags: Flag[]): Flag[] {
  const best = new Map<string, Flag>();
  for (const f of flags) {
    const k = mergeKey(f);
    const cur = best.get(k);
    if (
      !cur ||
      SEVERITY_RANK[f.severity] > SEVERITY_RANK[cur.severity] ||
      (f.severity === cur.severity && f.verified && !cur.verified)
    ) {
      best.set(k, f);
    }
  }
  return [...best.values()];
}

/** Rule flags whose quote overlaps an AI quote are already covered; the rest are appended. */
export function appendRuleFlags(ai: Flag[], rules: Flag[]): Flag[] {
  const aiQuotes = ai.map((f) => normalizeForMatch(f.quote ?? "")).filter((q) => q.length > 20);
  const overlaps = (q: string) => {
    const n = normalizeForMatch(q);
    const head = n.slice(0, 60);
    return aiQuotes.some((a) => a.includes(head) || n.includes(a.slice(0, 60)));
  };
  return [...ai, ...rules.filter((r) => !r.quote || !overlaps(r.quote))];
}

async function toFlag(raw: AiFlagRaw, doc: LegalDoc, normChunk: string): Promise<Flag> {
  const quote = raw.quote.slice(0, 300);
  const f: Flag = {
    id: `ai-${(await sha256(`${raw.category}|${raw.title}|${quote}`)).slice(0, 12)}`,
    source: "ai",
    category: raw.category,
    severity: raw.severity,
    title: raw.title,
    plain: raw.plain,
    quote,
    verified: verifyQuote(quote, normChunk),
    docUrl: doc.url,
    docTitle: doc.title,
  };
  if (raw.longTerm) f.longTerm = raw.longTerm;
  if (raw.action) f.action = raw.action;
  if (raw.common !== undefined) f.common = raw.common;
  return f;
}

export function createReviewer(s: Settings, fetchFn: FetchFn): AiReviewer {
  return {
    identity: `${s.provider}|${effectiveModel(s)}|${s.baseUrl}|${s.profile}`,
    async run(docs, ruleFlags, onProgress): Promise<AiOutput> {
      const jobs = docs.flatMap((doc) => {
        const chunks = chunkText(doc.text);
        return chunks.map((text, i) => ({ doc, text, part: i + 1, parts: chunks.length }));
      });
      let done = 0;
      const partialErrors: string[] = [];
      let firstError: unknown;
      onProgress(`The AI is reading part 1 of ${jobs.length}…`);
      const results = await pool(jobs, Math.max(1, s.concurrency), async (job) => {
        try {
          const r = await askJson(
            s,
            fetchFn,
            MAP_SYSTEM,
            mapPrompt({
              docTitle: job.doc.title,
              part: job.part,
              parts: job.parts,
              text: job.text,
              profile: s.profile,
            }),
            MapResponseSchema,
            MAP_TOKENS,
          );
          const norm = normalizeForMatch(job.text);
          return {
            flags: await Promise.all(r.flags.map((f) => toFlag(f, job.doc, norm))),
            good: r.good,
          };
        } catch (e) {
          firstError ??= e;
          partialErrors.push(
            `${job.doc.title || job.doc.url} part ${job.part}: ${errorMessage(e)}`,
          );
          return null;
        } finally {
          done++;
          if (done < jobs.length)
            onProgress(`The AI is reading part ${done + 1} of ${jobs.length}…`);
        }
      });
      const ok = results.filter((r) => r !== null);
      // Every chunk failing is a failed review, not an empty one: the caller falls back to rules.
      if (!ok.length)
        throw firstError instanceof Error ? firstError : new Error("the AI returned nothing");

      const flags = appendRuleFlags(mergeAiFlags(ok.flatMap((r) => r.flags)), ruleFlags);
      const good = [...new Set(ok.flatMap((r) => r.good))].slice(0, 12);

      onProgress("The AI is writing the summary…");
      const out: AiOutput = { flags, good, optOuts: [], partialErrors };
      try {
        const red = await askJson(
          s,
          fetchFn,
          REDUCE_SYSTEM,
          reducePrompt(flags, s.profile),
          ReduceResponseSchema,
          REDUCE_TOKENS,
        );
        out.score = red.score;
        out.verdict = red.verdict;
        out.summary = red.summary;
        out.optOuts = red.optOuts;
      } catch (e) {
        // Spec: fall back to the rule score; runAnalysis does that when score is absent.
        partialErrors.push(`summary: ${errorMessage(e)}`);
      }
      return out;
    },
  };
}

/** Settings page "Test connection": one tiny round trip. */
export async function testConnection(
  s: Settings,
  fetchFn: FetchFn,
): Promise<{ ok: boolean; error?: string }> {
  const problem = aiConfigProblem(s);
  if (problem) return { ok: false, error: problem };
  try {
    const text = await callLLM(
      s,
      { system: TEST_SYSTEM, messages: [{ role: "user", content: "ping" }], maxTokens: 50 },
      fetchFn,
    );
    if (!/ok/i.test(text))
      return { ok: false, error: `The model answered, but not as expected: ${text.slice(0, 120)}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}
