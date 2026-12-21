import type { Severity } from "../../../core/types";

const STROKE: Record<Severity, string> = { high: "#c8102e", medium: "#e0a800", low: "#1e7b4f" };

export function ScoreRing({ score, verdict }: { score: number; verdict: Severity }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <svg
      width="64"
      height="64"
      viewBox="0 0 64 64"
      role="img"
      aria-label={`Risk score ${score} out of 100`}
      className="shrink-0"
    >
      <circle cx="32" cy="32" r={r} fill="none" stroke="#d8dde6" strokeWidth="6" />
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        stroke={STROKE[verdict]}
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={`${(score / 100) * c} ${c}`}
        transform="rotate(-90 32 32)"
      />
      <text x="32" y="37" textAnchor="middle" fontSize="16" fontWeight="600" fill="#1c2333">
        {score}
      </text>
    </svg>
  );
}
