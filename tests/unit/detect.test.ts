import { describe, expect, it } from "vitest";
import { detectLegalPage, findAgreeControls, scanPage, scanSignature } from "../../src/core/detect";
import { classifyLink, legaleseScore } from "../../src/core/patterns";
import { fixtureDoc } from "./helpers";

const visible = () => true;
const scan = (name: string, url = `https://shop.example/${name}`) =>
  scanPage(fixtureDoc(name, url), url, visible, 1000);

describe("agree controls", () => {
  it("finds a labelled terms checkbox and its legal links, near-agree first", () => {
    const { scan: s, agree } = scan("signup-checkbox.html");
    expect(agree.map((a) => a.kind)).toEqual(["checkbox"]);
    expect(s.checkboxCount).toBe(1);
    expect(s.links.slice(0, 2).map((l) => l.url)).toEqual([
      "https://shop.example/terms-aggressive.html",
      "https://shop.example/privacy-aggressive.html",
    ]);
    expect(s.links[0]).toMatchObject({ type: "terms", nearAgree: true, weight: 10 + 10 + 1 });
    const legal = s.links.find((l) => l.type === "legal");
    expect(legal?.nearAgree).toBe(false);
  });

  it("detects clickwrap 'By clicking Sign up, you agree…'", () => {
    const { scan: s, agree } = scan("signup-clickwrap.html");
    expect(agree.map((a) => a.kind)).toEqual(["clickwrap"]);
    expect(s.clickwrapCount).toBe(1);
    expect(s.links[0]?.nearAgree).toBe(true);
  });

  it("ignores cookie banners", () => {
    const { scan: s } = scan("cookie-banner.html");
    expect(s.agreeCount).toBe(0);
    expect(s.currentPageDoc).toBeNull();
  });

  it("skips invisible controls", () => {
    const doc = fixtureDoc("signup-checkbox.html");
    expect(findAgreeControls(doc, () => false)).toEqual([]);
  });

  it("reads aria-labelledby and nearby text for unlabelled checkboxes", () => {
    const doc = fixtureDoc("signup-checkbox.html");
    doc.body.innerHTML = `
      <span id="t">I accept the Terms</span><div role="checkbox" aria-labelledby="t"></div>
      <div><input type="checkbox"><span>I consent to the privacy notice</span></div>`;
    expect(findAgreeControls(doc, visible)).toHaveLength(2);
  });
});

describe("legal page detection", () => {
  it("recognises a terms page by path, length and legalese density", () => {
    const doc = detectLegalPage(
      fixtureDoc("terms-aggressive.html"),
      "https://shop.example/terms#s2",
      5,
    );
    expect(doc).toMatchObject({
      url: "https://shop.example/terms",
      type: "current-page",
      fetchedAt: 5,
      hash: "",
    });
  });
  it("rejects a long page whose path and title aren't legal", () => {
    const doc = fixtureDoc("terms-aggressive.html");
    doc.title = "Our blog";
    expect(detectLegalPage(doc, "https://shop.example/blog/post", 5)).toBeNull();
  });
  it("rejects a short legal-looking page", () => {
    expect(
      detectLegalPage(fixtureDoc("terms-v1.html"), "https://shop.example/terms", 5),
    ).toBeNull();
  });
});

describe("patterns", () => {
  it("classifies links by text and path", () => {
    expect(classifyLink("Terms of Service", "/x")).toEqual({ type: "terms", weight: 10 });
    expect(classifyLink("Read more", "/privacy-policy")).toEqual({ type: "privacy", weight: 7 });
    expect(classifyLink("Blog", "/blog")).toBeNull();
  });
  it("scores legalese density per 1,000 words", () => {
    expect(legaleseScore("the cat sat on the mat")).toBe(0);
    expect(legaleseScore("you shall indemnify us; liability is limited")).toBeGreaterThan(100);
  });
  it("signature changes only when links, agree count or legal-page flag change", () => {
    const l = [{ url: "a", text: "", type: "terms" as const, weight: 1, nearAgree: false }];
    expect(scanSignature(l, 1, false)).toBe(scanSignature([...l], 1, false));
    expect(scanSignature(l, 1, false)).not.toBe(scanSignature(l, 2, false));
  });
});
