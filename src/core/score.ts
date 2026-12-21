import type { Flag, Severity } from "./types";

export const SEVERITY_WEIGHT: Record<Severity, number> = { high: 14, medium: 6, low: 2 };
export const SEVERITY_RANK: Record<Severity, number> = { high: 2, medium: 1, low: 0 };

export function verdictFor(score: number): Severity {
  return score >= 60 ? "high" : score >= 30 ? "medium" : "low";
}

/**
 * score = round(100 × (1 − e^(−sum/45))) (spec §4.3). The curve gives diminishing
 * returns, so twenty low flags don't look as bad as five high ones.
 */
export function scoreFlags(flags: Pick<Flag, "severity">[]): { score: number; verdict: Severity } {
  const raw = flags.reduce((sum, f) => sum + SEVERITY_WEIGHT[f.severity], 0);
  const score = Math.round(100 * (1 - Math.exp(-raw / 45)));
  return { score, verdict: verdictFor(score) };
}

export function maxSeverity(a: Severity, b: Severity): Severity {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

export function atLeast(level: Severity, threshold: Severity): boolean {
  return SEVERITY_RANK[level] >= SEVERITY_RANK[threshold];
}

export function bySeverity<T extends Pick<Flag, "severity">>(flags: readonly T[]): T[] {
  return [...flags].sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
}
