// AI "better or worse" review of the changed paragraphs only (spec §4.7 A.3).
import type { DiffReviewResponse, Settings } from "../types";
import { askJson } from "./analyzeDocs";
import { DIFF_SYSTEM, diffPrompt } from "./prompts";
import type { FetchFn } from "./providers";
import { DiffReviewResponseSchema } from "./schemas";

/** Changed text sent to the model is capped, like a map chunk. */
const MAX_DIFF_CHARS = 18_000;

export function reviewChange(
  s: Settings,
  fetchFn: FetchFn,
  pairs: { before: string; after: string }[],
): Promise<DiffReviewResponse> {
  const kept: typeof pairs = [];
  let size = 0;
  for (const p of pairs) {
    size += p.before.length + p.after.length;
    if (size > MAX_DIFF_CHARS && kept.length) break;
    kept.push({
      before: p.before.slice(0, MAX_DIFF_CHARS),
      after: p.after.slice(0, MAX_DIFF_CHARS),
    });
  }
  return askJson(s, fetchFn, DIFF_SYSTEM, diffPrompt(kept), DiffReviewResponseSchema, 800);
}
