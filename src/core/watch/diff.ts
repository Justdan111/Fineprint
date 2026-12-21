// Paragraph diff with word-level detail inside changed paragraphs (spec §4.7 A.1),
// plus the rule-flag delta (A.2).
import { diffArrays, diffWords } from "diff";
import { paragraphs } from "../extract";
import { SEVERITY_RANK } from "../score";
import type { ChangeDirection, DiffPart, Flag, SeverityChange } from "../types";

/** Unchanged paragraphs kept around each change for context; the rest collapse to "…". */
const CONTEXT = 1;
export const ELLIPSIS = "…";
const PARA = "\n\n";
/** Below this share of unchanged text, a paragraph counts as rewritten rather than edited. */
const REWRITE_RATIO = 0.5;

export interface DocDiff {
  parts: DiffPart[];
  /** Changed paragraphs only, before and after: what the AI review sees (A.3). */
  pairs: { before: string; after: string }[];
}

function push(parts: DiffPart[], type: DiffPart["type"], text: string) {
  if (!text) return;
  const last = parts.at(-1);
  if (last?.type === type) last.text += text;
  else parts.push({ type, text });
}

export function diffDocs(before: string, after: string): DocDiff {
  const hunks = diffArrays(paragraphs(before), paragraphs(after));
  const parts: DiffPart[] = [];
  const pairs: DocDiff["pairs"] = [];

  for (let i = 0; i < hunks.length; i++) {
    const h = hunks[i];
    if (!h) continue;
    if (!h.added && !h.removed) {
      const first = i === 0;
      const last = i === hunks.length - 1;
      const head = first ? [] : h.value.slice(0, CONTEXT);
      const tail = last ? [] : h.value.slice(-CONTEXT);
      // "…" marks skipped paragraphs, so the reader knows the excerpt isn't the whole document.
      const shown =
        h.value.length > head.length + tail.length ? [...head, ELLIPSIS, ...tail] : h.value;
      push(parts, "same", shown.join(PARA) + PARA);
      continue;
    }
    const removed = h.removed ? h.value : [];
    const next = hunks[i + 1];
    const added = h.added ? h.value : next?.added ? next.value : [];
    if (h.removed && next?.added) i++;
    const b = removed.join(PARA);
    const a = added.join(PARA);
    pairs.push({ before: b, after: a });
    const words = b && a ? diffWords(b, a) : [];
    const kept = words.reduce((n, w) => (w.added || w.removed ? n : n + w.value.length), 0);
    if (b && a && kept / Math.max(a.length, b.length) >= REWRITE_RATIO) {
      // A lightly edited paragraph: show the words that changed.
      for (const w of words)
        push(parts, w.added ? "added" : w.removed ? "removed" : "same", w.value);
    } else if (b && a) {
      // Mostly rewritten: interleaved words would be unreadable, so old then new, whole.
      push(parts, "removed", b);
      push(parts, "same", PARA);
      push(parts, "added", a);
    } else {
      push(parts, a ? "added" : "removed", a || b);
    }
    push(parts, "same", PARA);
  }
  const end = parts.at(-1);
  if (end?.type === "same") end.text = end.text.replace(/\s+$/, "");
  return { parts: parts.filter((p) => p.text), pairs };
}

export interface FlagDelta {
  added: Flag[];
  removed: Flag[];
  severityChanges: SeverityChange[];
}

/** Compares rule flags by id: rule ids are stable, so the same clause keeps its id. */
export function flagDelta(before: Flag[], after: Flag[]): FlagDelta {
  const old = new Map(before.map((f) => [f.id, f]));
  const now = new Map(after.map((f) => [f.id, f]));
  const severityChanges: SeverityChange[] = [];
  for (const [id, f] of now) {
    const o = old.get(id);
    if (o && o.severity !== f.severity)
      severityChanges.push({ id, from: o.severity, to: f.severity });
  }
  return {
    added: after.filter((f) => !old.has(f.id)),
    removed: before.filter((f) => !now.has(f.id)),
    severityChanges,
  };
}

/** Without AI: worse when clauses were added or got more serious, better when only removed. */
export function directionOf(d: FlagDelta): ChangeDirection {
  const up = d.severityChanges.some((c) => SEVERITY_RANK[c.to] > SEVERITY_RANK[c.from]);
  const down = d.severityChanges.some((c) => SEVERITY_RANK[c.to] < SEVERITY_RANK[c.from]);
  if (d.added.length || up) return "worse";
  if (d.removed.length || down) return "better";
  return "unknown";
}

export function deltaSummary(d: FlagDelta): string {
  const list = (fs: Flag[]) => fs.map((f) => f.title.toLowerCase()).join(", ");
  const bits: string[] = [];
  if (d.added.length) bits.push(`New: ${list(d.added)}.`);
  if (d.removed.length) bits.push(`No longer there: ${list(d.removed)}.`);
  if (d.severityChanges.length)
    bits.push(`${d.severityChanges.length} clause(s) changed in seriousness.`);
  return (
    bits.join(" ") ||
    "The wording changed, but none of the clauses Fineprint looks for were added or removed."
  );
}
