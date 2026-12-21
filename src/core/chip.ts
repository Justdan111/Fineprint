import { bySeverity } from "./score";
import type { AnalysisResult, ChipState } from "./types";

/** Reduces a result to what the in-page chip and gate show. */
export function toChipState(r: AnalysisResult | null): ChipState | null {
  if (!r) return null;
  const chip: ChipState = {
    status: r.status,
    mode: r.mode,
    verdict: r.verdict,
    score: r.score,
    flagCount: r.flags.length,
    highCount: r.flags.filter((f) => f.severity === "high").length,
    top: bySeverity(r.flags)
      .slice(0, 4)
      .map((f) => ({
        title: f.title,
        severity: f.severity,
        plain: f.plain,
        ...(f.longTerm ? { longTerm: f.longTerm } : {}),
      })),
  };
  if (r.progress) chip.progress = r.progress;
  if (r.error) chip.error = r.error;
  if (r.summary) chip.summary = r.summary;
  return chip;
}
