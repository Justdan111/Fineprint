import { describe, expect, it } from "vitest";
import { isCosmeticChange } from "../../src/core/watch/cosmetic";
import { fixtureText } from "./helpers";

describe("cosmetic-change filter", () => {
  it("ignores date and 'Last updated' changes", () => {
    expect(
      isCosmeticChange(
        "Last updated: January 5, 2026\n\nWe may end your account.",
        "Last updated: February 9, 2026\n\nWe may end your account.",
      ),
    ).toBe(true);
    expect(
      isCosmeticChange("Effective as of 2026-01-05. Terms.", "Effective as of 2026-03-01. Terms."),
    ).toBe(true);
    expect(isCosmeticChange("© 2025 Snapcart Inc.\nTerms.", "© 2026 Snapcart Inc.\nTerms.")).toBe(
      true,
    );
    expect(isCosmeticChange("Updated 5 January 2026.", "Updated 9th of March 2026.")).toBe(true);
  });
  it("ignores whitespace and punctuation churn", () => {
    expect(isCosmeticChange("You  agree to   these terms.", "You agree to these terms")).toBe(true);
  });
  it("doesn't treat list items or long lines after © as copyright notices", () => {
    expect(
      isCosmeticChange(
        "(c) we keep your data for 30 days.",
        "(c) we keep your data forever and sell it.",
      ),
    ).toBe(false);
    expect(
      isCosmeticChange(
        "© 2025 Snapcart Inc.",
        "© 2025 Snapcart Inc. may sell your personal data to anyone.",
      ),
    ).toBe(false);
    expect(
      isCosmeticChange(
        "Copyright 2024–2025 Acme Ltd. All rights reserved.",
        "Copyright 2024–2026 Acme Ltd. All rights reserved.",
      ),
    ).toBe(true);
  });

  it("stays fast on hostile input (no catastrophic backtracking)", () => {
    const evil = [
      `©${"A".repeat(5000)}!`,
      `© ${"Aa ".repeat(60)}!`,
      `Last updated${" .".repeat(5000)}x`,
      "January 1, 2026 ".repeat(2000),
    ];
    const t0 = performance.now();
    for (const e of evil) isCosmeticChange(e, `${e}?`);
    expect(performance.now() - t0).toBeLessThan(200);
  });

  it("does not ignore real wording changes", () => {
    expect(
      isCosmeticChange(
        "Effective immediately.\nTerms.",
        "Effective immediately, we may sell your data.\nTerms.",
      ),
    ).toBe(false);
    expect(
      isCosmeticChange(
        "Last updated: January 5, 2026",
        "Last updated: January 5, 2026. We now use arbitration.",
      ),
    ).toBe(false);
    expect(isCosmeticChange("Disputes go to court.", "Disputes go to binding arbitration.")).toBe(
      false,
    );
    expect(isCosmeticChange("Refunds within 30 days.", "Refunds within 3 days.")).toBe(false);
  });
  it("treats the cosmetic fixture as cosmetic and v2 as real", async () => {
    const v1 = await fixtureText("terms-v1.html");
    expect(isCosmeticChange(v1, await fixtureText("terms-v1-cosmetic.html"))).toBe(true);
    expect(isCosmeticChange(v1, await fixtureText("terms-v2.html"))).toBe(false);
  });
});
