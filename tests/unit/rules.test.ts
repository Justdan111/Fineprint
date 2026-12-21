import { describe, expect, it } from "vitest";
import { extractFromDocument } from "../../src/core/extract";
import {
  parseSuggestedDays,
  ruleMatches,
  RULES,
  runRules,
  runRulesOnDocs,
  splitSentences,
} from "../../src/core/rules";
import { scoreFlags } from "../../src/core/score";
import { fixtureDoc } from "./helpers";

describe("rule set", () => {
  it("has at least 32 rules across the 6 categories with unique ids", () => {
    expect(RULES.length).toBeGreaterThanOrEqual(32);
    expect(new Set(RULES.map((r) => r.category))).toEqual(
      new Set(["Disputes", "Your data", "Your content", "Money", "Their power", "Liability"]),
    );
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
  });

  it("includes the rules new in v1", () => {
    const ids = RULES.map((r) => r.id);
    for (const id of [
      "data-export-fee",
      "minimum-term",
      "third-party-terms",
      "children-data",
      "location-of-data",
      "auto-opt-in-marketing",
    ]) {
      expect(ids).toContain(id);
    }
  });

  it("marks auto-renewal, free trial and price change as remindable", () => {
    const remindable = RULES.filter((r) => r.remindable)
      .map((r) => r.id)
      .sort();
    expect(remindable).toEqual(["auto-renew", "free-trial", "price-change"]);
  });
});

describe.each(RULES.map((r) => [r.id, r] as const))("rule %s", (_id, rule) => {
  it("has a positive and a negative example", () => {
    expect(rule.examples.match.length).toBeGreaterThan(0);
    expect(rule.examples.noMatch.length).toBeGreaterThan(0);
  });
  it.each(rule.examples.match)("matches: %s", (s) => {
    expect(ruleMatches(rule, s)).toBe(true);
  });
  it.each(rule.examples.noMatch)("doesn't match: %s", (s) => {
    expect(ruleMatches(rule, s)).toBe(false);
  });
});

describe("splitSentences", () => {
  it("splits on punctuation before a capital and on newlines, dropping short fragments", () => {
    const s = splitSentences(
      "Short. This sentence is long enough to keep around; Another one follows here.\nAnd a new line with plenty of words in it",
    );
    expect(s).toEqual([
      "This sentence is long enough to keep around;",
      "Another one follows here.",
      "And a new line with plenty of words in it",
    ]);
  });
  it("doesn't split inside abbreviations followed by lowercase", () => {
    expect(
      splitSentences("Prices are in U.S. dollars and are charged monthly to your card."),
    ).toHaveLength(1);
  });
});

describe("runRules on fixtures", () => {
  const read = (name: string) => extractFromDocument(fixtureDoc(name));

  it("flags every rule across the aggressive terms and privacy policy, with a high verdict", () => {
    const terms = read("terms-aggressive.html");
    const privacy = read("privacy-aggressive.html");
    const flags = runRulesOnDocs([
      { url: "https://shop.example/terms", ...terms },
      { url: "https://shop.example/privacy", ...privacy },
    ]);
    const missing = RULES.map((r) => r.id).filter((id) => !flags.some((f) => f.id === id));
    expect(missing).toEqual([]);
    expect(scoreFlags(flags).verdict).toBe("high");
  });

  it("gives the fair terms a low verdict", () => {
    const { text } = read("terms-fair.html");
    const flags = runRules(text);
    expect(scoreFlags(flags).verdict).toBe("low");
    expect(flags.filter((f) => f.severity === "high")).toEqual([]);
  });

  it("keeps the first match as the quote, counts extras and records the document", () => {
    const text =
      "Your plan will automatically renew every month.\nAfter that it will auto-renew again every year.";
    const [flag] = runRules(text, { url: "https://x.test/terms", title: "Terms" });
    expect(flag).toMatchObject({
      id: "auto-renew",
      source: "rules",
      quote: "Your plan will automatically renew every month.",
      extraMatches: 1,
      docUrl: "https://x.test/terms",
      remindable: true,
      suggestedDays: 30,
    });
  });

  it("parses the trial length into suggestedDays", () => {
    const [flag] = runRules(
      "Your free trial lasts 7 days, after which it converts to a paid subscription.",
    );
    expect(flag?.id).toBe("free-trial");
    expect(flag?.suggestedDays).toBe(7);
  });
});

describe("parseSuggestedDays", () => {
  it.each([
    ["within 7 days", 7],
    ["a 14-day trial", 14],
    ["after one month", 30],
    ["thirty (30) days", 30],
    ["two weeks", 14],
  ])("%s → %i", (text, days) => {
    expect(parseSuggestedDays(text)).toBe(days);
  });
  it("returns undefined without a period", () => {
    expect(parseSuggestedDays("renews automatically")).toBeUndefined();
  });
});
