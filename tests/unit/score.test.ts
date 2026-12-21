import { describe, expect, it } from "vitest";
import { atLeast, maxSeverity, scoreFlags, verdictFor } from "../../src/core/score";
import type { Severity } from "../../src/core/types";

const flags = (...s: Severity[]) => s.map((severity) => ({ severity }));

describe("scoreFlags", () => {
  it.each([
    [[], 0, "low"],
    [["low"], 4, "low"],
    [["medium", "medium"], 23, "low"],
    [["high", "medium"], 36, "medium"],
    [["high", "high", "high"], 61, "high"],
    [["high", "high", "high", "high", "high", "high", "high", "high"], 92, "high"],
  ] as const)("%j → %i (%s)", (input, score, verdict) => {
    expect(scoreFlags(flags(...input))).toEqual({ score, verdict });
  });

  it("has diminishing returns: twenty lows score below five highs", () => {
    expect(scoreFlags(flags(...Array<Severity>(20).fill("low"))).score).toBeLessThan(
      scoreFlags(flags(...Array<Severity>(5).fill("high"))).score,
    );
  });
});

describe("verdict helpers", () => {
  it("uses the 60/30 thresholds", () => {
    expect(verdictFor(60)).toBe("high");
    expect(verdictFor(59)).toBe("medium");
    expect(verdictFor(30)).toBe("medium");
    expect(verdictFor(29)).toBe("low");
  });
  it("compares severities", () => {
    expect(maxSeverity("low", "high")).toBe("high");
    expect(atLeast("medium", "medium")).toBe(true);
    expect(atLeast("low", "medium")).toBe(false);
  });
});
