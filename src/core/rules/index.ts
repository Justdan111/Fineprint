// The offline rules engine (spec §4.3): free, instant, no API key.
import type { Flag, Rule } from "../types";
import { contentRules } from "./content";
import { dataRules } from "./data";
import { disputesRules } from "./disputes";
import { liabilityRules } from "./liability";
import { moneyRules } from "./money";
import { powerRules } from "./power";

export const RULES: readonly Rule[] = [
  ...disputesRules,
  ...dataRules,
  ...contentRules,
  ...moneyRules,
  ...powerRules,
  ...liabilityRules,
];

/**
 * Bump when rules change meaningfully. It's part of the analysis cache key, so
 * cached reports from older rules are recomputed instead of shown stale.
 */
export const RULES_VERSION = 1;

const MIN_SENTENCE = 25;
const MAX_QUOTE = 400;
const MAX_MATCHES = 3;

/** Splits on .;:!? followed by a capital (or opening quote/paren), or on newlines; drops fragments under 25 chars. */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.;:!?])\s+(?=[A-Z(“"])|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= MIN_SENTENCE);
}

function isExcluded(rule: Rule, sentence: string): boolean {
  if (!rule.unless) return false;
  const list = Array.isArray(rule.unless) ? rule.unless : [rule.unless];
  return list.some((re) => re.test(sentence));
}

export function ruleMatches(rule: Rule, sentence: string): boolean {
  return !isExcluded(rule, sentence) && rule.patterns.some((re) => re.test(sentence));
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  fourteen: 14,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  sixty: 60,
  ninety: 90,
};
const UNIT_DAYS: Record<string, number> = { day: 1, week: 7, month: 30, year: 365 };

const PERIOD_WORDS: Record<string, number> = {
  daily: 1,
  weekly: 7,
  monthly: 30,
  annually: 365,
  yearly: 365,
};

/**
 * "7 days", "14-day", "one month", "thirty (30) days", "every month", "monthly" → days.
 * Used to default a reminder date (§4.7 B).
 */
export function parseSuggestedDays(text: string): number | undefined {
  const m =
    /\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|fourteen|fifteen|twenty|thirty|sixty|ninety)\s*(?:\(\d{1,3}\)\s*)?[-\s]?(day|week|month|year)s?\b/i.exec(
      text,
    );
  if (m?.[1] && m[2]) {
    const raw = m[1].toLowerCase();
    const n = /^\d+$/.test(raw) ? Number(raw) : NUMBER_WORDS[raw];
    const unit = UNIT_DAYS[m[2].toLowerCase()];
    if (n !== undefined && unit !== undefined && n * unit > 0 && n * unit <= 400) return n * unit;
  }
  const every = /\b(?:every|each)\s+(day|week|month|year)\b/i.exec(text)?.[1];
  if (every) return UNIT_DAYS[every.toLowerCase()];
  const word = /\b(daily|weekly|monthly|annually|yearly)\b/i.exec(text)?.[1];
  return word ? PERIOD_WORDS[word.toLowerCase()] : undefined;
}

export interface DocMeta {
  url?: string;
  title?: string;
}

/** One flag per matching rule: the first matching sentence is the quote, the rest are counted. */
export function runRules(text: string, doc: DocMeta = {}, rules: readonly Rule[] = RULES): Flag[] {
  const sentences = splitSentences(text);
  const flags: Flag[] = [];
  for (const rule of rules) {
    const matches: string[] = [];
    for (const s of sentences) {
      if (ruleMatches(rule, s)) matches.push(s);
      if (matches.length >= MAX_MATCHES) break;
    }
    const first = matches[0];
    if (first === undefined) continue;
    const flag: Flag = {
      id: rule.id,
      source: "rules",
      category: rule.category,
      severity: rule.severity,
      title: rule.title,
      plain: rule.plain,
      longTerm: rule.longTerm,
      action: rule.action,
      quote: first.slice(0, MAX_QUOTE),
      extraMatches: matches.length - 1,
    };
    if (doc.url) flag.docUrl = doc.url;
    if (doc.title) flag.docTitle = doc.title;
    if (rule.remindable) {
      flag.remindable = true;
      const days = parseSuggestedDays(matches.join(" "));
      if (days !== undefined) flag.suggestedDays = days;
    }
    flags.push(flag);
  }
  return flags;
}

/** Rule flags across several documents, one per rule id (the first document that triggers it wins). */
export function runRulesOnDocs(docs: { url: string; title: string; text: string }[]): Flag[] {
  const seen = new Set<string>();
  const out: Flag[] = [];
  for (const d of docs) {
    for (const f of runRules(d.text, d)) {
      if (seen.has(f.id)) continue;
      seen.add(f.id);
      out.push(f);
    }
  }
  return out;
}
