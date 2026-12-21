// Patterns for spotting legal documents and "I agree" controls (spec §4.1).
import type { DocType } from "./types";

type LinkPattern = readonly [RegExp, Exclude<DocType, "current-page">, number];

/** Anchor text that suggests a legal document. Higher weight = more likely to matter. */
export const LINK_TEXT_PATTERNS: readonly LinkPattern[] = [
  [/terms\s*(of|&|and)?\s*(service|use|conditions|sale)|\bt\s*&\s*c'?s?\b|\btos\b/i, "terms", 10],
  [/\bterms\b/i, "terms", 7],
  [
    /user\s+agreement|subscriber\s+agreement|customer\s+agreement|service\s+agreement|rental\s+agreement/i,
    "terms",
    9,
  ],
  [/\beula\b|end[-\s]user\s+licen[cs]e/i, "eula", 9],
  [/privacy\s*(policy|notice|statement)?|data\s+(policy|protection)/i, "privacy", 8],
  [/subscription\s+terms|billing\s+terms|refund\s+policy|cancellation\s+policy/i, "billing", 8],
  [/acceptable\s+use|community\s+guidelines|content\s+policy/i, "usage", 5],
  [/cookie\s+(policy|notice)/i, "cookies", 3],
  [/\blegal\b/i, "legal", 3],
];

/** URL paths that suggest a legal document. */
export const LINK_PATH_PATTERNS: readonly LinkPattern[] = [
  [
    /\/(terms|tos|terms-of-service|terms-of-use|terms-and-conditions|conditions|user-agreement)(\/|\.|$|\?|#|-)/i,
    "terms",
    8,
  ],
  [/\/(eula|license-agreement)(\/|\.|$|\?|#)/i, "eula", 8],
  [/\/(privacy|privacy-policy|privacy-notice|data-policy)(\/|\.|$|\?|#|-)/i, "privacy", 7],
  [/\/(refund|billing|subscription)[-_]?(policy|terms)?(\/|\.|$|\?|#)/i, "billing", 6],
  [/\/legal(\/|\.|$|\?|#)/i, "legal", 4],
  [/\/cookie[-_]?(policy|notice)?(\/|\.|$|\?|#)/i, "cookies", 2],
];

/** Words near a checkbox or button that mean "you are agreeing to legal terms". */
export const AGREE_CONTEXT =
  /\b(terms|conditions|privacy|policy|agreement|eula|licen[cs]e|consent)\b/i;
export const AGREE_VERB =
  /\b(i\s+agree|agree|accept|consent|i\s+have\s+read|i\s+acknowledge|by\s+(clicking|signing|continuing|creating|registering|tapping|using))\b/i;
/** "By clicking / signing up / continuing… you agree" (§4.1 clickwrap). */
export const CLICKWRAP_PHRASE =
  /\bby\s+(clicking|signing|continuing|creating|registering|tapping|joining|using|proceeding)\b[^.]{0,120}\b(agree|accept|consent|acknowledge)/i;
export const SUBMIT_LIKE =
  /\b(sign\s*up|register|create|continue|join|get\s+started|submit|next|start)\b/i;
export const AGREE_ON_BUTTON = /\b(agree|accept)\b/i;
const COOKIE_WORD = /\bcookies?\b/i;
const TERMS_WORD = /\b(terms|conditions|agreement|eula)\b/i;

/** Cookie banners mention cookies but not terms or agreement (§4.1: skip them). */
export function looksLikeCookieBanner(text: string): boolean {
  return COOKIE_WORD.test(text) && !TERMS_WORD.test(text);
}

/** Legalese markers used for the density check (§4.1). */
const LEGALESE: readonly RegExp[] = [
  /\bshall\b/gi,
  /\bherein(after)?\b/gi,
  /\bliabilit(y|ies)\b/gi,
  /\bliable\b/gi,
  /\bgoverning\s+law\b|\bgoverned\s+by\b/gi,
  /\bindemnif(y|ication)\b/gi,
  /\bwarrant(y|ies)\b/gi,
  /\barbitrat(ion|e)\b/gi,
  /\bterminat(e|ion)\b/gi,
  /\bthird[-\s]part(y|ies)\b/gi,
  /\bpersonal\s+(data|information)\b/gi,
  /\bthese\s+terms\b/gi,
  /\bprovisions?\b/gi,
  /\bagreement\b/gi,
];

export const LEGAL_PATH_OR_TITLE = /(terms|tos|conditions|privacy|eula|legal|agreement|policy)/i;

export function classifyLink(
  text: string,
  pathAndQuery: string,
): { type: Exclude<DocType, "current-page">; weight: number } | null {
  let best: { type: Exclude<DocType, "current-page">; weight: number } | null = null;
  const t = text.trim().slice(0, 120);
  for (const [re, type, weight] of LINK_TEXT_PATTERNS) {
    if (re.test(t) && (!best || weight > best.weight)) best = { type, weight };
  }
  for (const [re, type, weight] of LINK_PATH_PATTERNS) {
    if (re.test(pathAndQuery) && (!best || weight > best.weight)) best = { type, weight };
  }
  return best;
}

/** Legalese hits per 1,000 words. Each marker is capped so one repeated word can't carry a page. */
export function legaleseScore(text: string): number {
  if (!text) return 0;
  let hits = 0;
  for (const re of LEGALESE) {
    const m = text.match(re);
    if (m) hits += Math.min(m.length, 15);
  }
  const words = text.split(/\s+/).filter(Boolean).length || 1;
  return (hits / words) * 1000;
}
