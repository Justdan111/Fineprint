import { describe, expect, it } from "vitest";
import { chunkText } from "../../src/core/llm/chunk";

describe("chunkText", () => {
  it("keeps short text whole", () => {
    expect(chunkText("One.\n\nTwo.")).toEqual(["One.\n\nTwo."]);
  });

  it("splits at paragraph boundaries and respects the limit", () => {
    const paras = Array.from({ length: 10 }, (_, i) => `Paragraph ${i} ${"x".repeat(80)}.`);
    const chunks = chunkText(paras.join("\n\n"), 300);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(300);
      // No paragraph is cut in half.
      for (const p of c.split("\n\n")) expect(paras).toContain(p);
    }
    expect(chunks.join("\n\n")).toBe(paras.join("\n\n"));
  });

  it("splits an oversized paragraph at sentences, then hard-cuts", () => {
    const long = Array.from({ length: 20 }, (_, i) => `Sentence ${i} is here.`).join(" ");
    for (const c of chunkText(long, 100)) expect(c.length).toBeLessThanOrEqual(100);
    for (const c of chunkText("y".repeat(250), 100)) expect(c.length).toBeLessThanOrEqual(100);
    expect(chunkText("y".repeat(250), 100).join("")).toHaveLength(250);
  });

  it("defaults to about 18k characters", () => {
    const text = Array.from({ length: 100 }, () => "z".repeat(999)).join("\n\n");
    const chunks = chunkText(text);
    expect(chunks.every((c) => c.length <= 18_000)).toBe(true);
    expect(chunks[0]?.length).toBeGreaterThan(15_000);
  });
});
