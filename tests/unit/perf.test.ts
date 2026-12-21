// Spec §9: the offline report is ready in under 1 s once the documents are fetched.
import { describe, expect, it } from "vitest";
import { runRulesOnDocs } from "../../src/core/rules";
import { scoreFlags } from "../../src/core/score";
import type { LegalDoc } from "../../src/core/types";
import { fixtureText } from "./helpers";

describe("performance budgets", () => {
  it("rules and score over ~150k characters of terms take well under 1 s", async () => {
    const terms = await fixtureText("terms-aggressive.html");
    const privacy = await fixtureText("privacy-aggressive.html");
    // Repeat the fixtures up to the per-document cap, the worst case the pipeline accepts.
    const big = (t: string) => t.repeat(Math.ceil(75_000 / t.length)).slice(0, 75_000);
    const docs: LegalDoc[] = [
      {
        url: "https://x.test/terms",
        title: "Terms",
        type: "terms",
        text: big(terms),
        fetchedAt: 0,
        hash: "",
      },
      {
        url: "https://x.test/privacy",
        title: "Privacy",
        type: "privacy",
        text: big(privacy),
        fetchedAt: 0,
        hash: "",
      },
    ];
    const t0 = performance.now();
    const flags = runRulesOnDocs(docs);
    scoreFlags(flags);
    const ms = performance.now() - t0;
    expect(flags.length).toBeGreaterThan(20);
    expect(ms).toBeLessThan(1000);
  });
});
