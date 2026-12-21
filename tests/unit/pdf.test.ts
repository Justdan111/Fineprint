import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractPdf, itemsToText, type PdfLib } from "../../src/core/pdf";
import { runRules } from "../../src/core/rules";
import { FIXTURES } from "./helpers";

describe("extractPdf", () => {
  it("extracts the fixture PDF's text layer across pages, with its title", async () => {
    // The legacy build is the one that runs in Node; the extension uses the modern build.
    const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as PdfLib;
    const data = new Uint8Array(readFileSync(path.join(FIXTURES, "terms.pdf")));
    const { title, text } = await extractPdf(pdfjs, data);
    expect(title).toBe("Zipscoot Rental Agreement");
    expect(text).toContain("Your Zipscoot Pass will automatically renew every month");
    expect(text).toContain("legal@zipscoot.example"); // last line, page 2
    const ids = runRules(text).map((f) => f.id);
    expect(ids).toEqual(expect.arrayContaining(["auto-renew", "arbitration", "indemnify"]));
  });
});

describe("itemsToText", () => {
  it("breaks lines on y changes and paragraphs on large gaps", () => {
    const t = itemsToText([
      { str: "Line one", transform: [0, 0, 0, 0, 0, 700] },
      { str: "line two", transform: [0, 0, 0, 0, 0, 686] },
      { str: "New para", transform: [0, 0, 0, 0, 0, 640] },
    ]);
    expect(t).toBe("Line one\nline two\n\nNew para");
  });
});
