import { describe, expect, it } from "vitest";
import {
  cleanText,
  extractFromDocument,
  extractFromHtml,
  paragraphs,
} from "../../src/core/extract";
import { domParser, fixture, fixtureDoc } from "./helpers";

describe("extractFromDocument", () => {
  const { title, text } = extractFromDocument(fixtureDoc("terms-aggressive.html"));

  it("keeps headings and paragraphs", () => {
    expect(title).toBe("Snapcart Terms of Service");
    expect(text).toContain("1. Subscriptions and billing");
    expect(text).toContain("Paid plans automatically renew");
    expect(text).toContain("6. Disputes");
  });

  it("removes nav, header and footer", () => {
    expect(text).not.toContain("Pricing");
    expect(text).not.toContain("© 2026 Snapcart");
  });

  it("separates block elements into paragraphs without splitting a <p> on source newlines", () => {
    const paras = paragraphs(text);
    const billing = paras.find((p) => p.startsWith("Paid plans"));
    expect(billing).toContain("until you cancel. Your free trial lasts 7 days");
    expect(paras).toContain("1. Subscriptions and billing");
  });

  it("doesn't mutate the live page", () => {
    const doc = fixtureDoc("terms-aggressive.html");
    extractFromDocument(doc);
    expect(doc.querySelector("nav")).not.toBeNull();
  });
});

describe("extractFromHtml", () => {
  it("parses HTML strings (the offscreen path) with a base URL", () => {
    const r = extractFromHtml(
      fixture("terms-fair.html"),
      "https://fair.example/terms",
      domParser(),
    );
    expect(r.title).toBe("Fairnote Terms of Use");
    expect(r.text).toContain("We do not sell or share your personal information");
    expect(r.text).not.toContain("About");
  });

  it("falls back to body when there is no main/article", () => {
    const r = extractFromHtml(
      "<html><body><p>Hello there, these are the terms.</p><footer>x</footer></body></html>",
      "https://a.test/",
      domParser(),
    );
    expect(r.text).toBe("Hello there, these are the terms.");
  });
});

describe("cleanText", () => {
  it("collapses whitespace and blank lines", () => {
    expect(cleanText("  a \u00a0 b \n\n\n\n c  ")).toBe("a b\n\nc");
  });
});
