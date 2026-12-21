// Cosmetic-change filter (spec §4.7 A): edits that only touch dates, whitespace or
// "Last updated" lines don't count as a change. The hash is updated silently instead.
import { normalizeForMatch } from "../util/hash";

const MONTHS =
  "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";

/**
 * Lines that, once dates are gone, say nothing but "Last updated" / "Effective date" /
 * "Version 3". Only label-only lines go: "Effective immediately, we may sell your data"
 * must still count as a change.
 */
const LABEL_LINE =
  /^[ \t]*(?:(?:last|recently)\s+)?(?:updated|modified|revised|changed|reviewed|effective|version|v)(?:\s+(?:date|on|as\s+of|from|version))?[\s:.,\-–—]*(?:v?\d+(?:\.\d+)*)?[\s:.,\-–—]*$/gim;
/**
 * A bare copyright notice: "© 2025 Snapcart Inc. All rights reserved." The holder is a few
 * capitalised words at most (no i flag, so [A-Z] means capitals), and "(c)" isn't accepted: it's also a list marker ("(c) we may…").
 */
const COPYRIGHT_LINE =
  /^[ \t]*(?:©|[Cc]opyright\b|COPYRIGHT\b)[ \t]*(?:©[ \t]*)?(?:\d{4}(?:[ \t]*[-–][ \t]*\d{4})?[ \t]*)?(?:[A-Z][\w&.,'-]*[ \t]*){0,5}(?:[Aa]ll [Rr]ights [Rr]eserved\.?)?[ \t]*$/gm;

const DATES: RegExp[] = [
  new RegExp(`\\b(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b`, "gi"), // January 5, 2026
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${MONTHS})\\.?,?\\s+\\d{4}\\b`, "gi"), // 5 January 2026
  new RegExp(`\\b(?:${MONTHS})\\.?\\s+\\d{4}\\b`, "gi"), // January 2026
  /\b\d{4}-\d{2}-\d{2}(?:T[\d:.]+Z?)?\b/g, // 2026-01-05
  /\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b/g, // 05/01/2026
];

/** The text with date lines and dates removed, normalised: equal outputs mean a cosmetic change. */
export function cosmeticNormal(text: string): string {
  let t = text;
  for (const re of DATES) t = t.replace(re, " ");
  t = t.replace(COPYRIGHT_LINE, " ").replace(LABEL_LINE, " ");
  return normalizeForMatch(t);
}

export function isCosmeticChange(before: string, after: string): boolean {
  return cosmeticNormal(before) === cosmeticNormal(after);
}
