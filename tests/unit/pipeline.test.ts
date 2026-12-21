import { describe, expect, it, vi } from "vitest";
import { runAnalysis, type AnalyzeDeps, type AiReviewer } from "../../src/core/analyze";
import { extractFromHtml } from "../../src/core/extract";
import { getDocument, type FetchDeps } from "../../src/core/fetchDoc";
import { pickDocs } from "../../src/core/pickDocs";
import { DEFAULT_SETTINGS } from "../../src/core/settings";
import type { AnalysisResult, LegalDoc, LegalLink, PageScan } from "../../src/core/types";
import { domParser, fixture } from "./helpers";

const link = (
  url: string,
  type: LegalLink["type"],
  weight: number,
  nearAgree = false,
): LegalLink => ({ url, text: "", type, weight, nearAgree });

const scanOf = (links: LegalLink[], extra: Partial<PageScan> = {}): PageScan => ({
  pageUrl: "https://shop.example/signup",
  pageTitle: "Sign up",
  links,
  agreeCount: 1,
  checkboxCount: 1,
  clickwrapCount: 0,
  currentPageDoc: null,
  manualUrls: [],
  at: 0,
  ...extra,
});

describe("pickDocs", () => {
  it("puts manual URLs first, then near-agree, then core docs by priority", () => {
    const picked = pickDocs(
      scanOf(
        [
          link("https://shop.example/privacy", "privacy", 8),
          link("https://shop.example/terms", "terms", 21, true),
          link("https://shop.example/cookies", "cookies", 3),
        ],
        {
          manualUrls: ["https://other.example/eula"],
        },
      ),
      4,
    );
    expect(picked.map((p) => p.url)).toEqual([
      "https://other.example/eula",
      "https://shop.example/terms",
      "https://shop.example/privacy",
    ]);
    expect(picked[0]).toMatchObject({ manual: true, sameSite: false });
  });

  it("only reads cookie and generic legal pages when fewer than 2 core docs exist", () => {
    const picked = pickDocs(
      scanOf([
        link("https://shop.example/terms", "terms", 10),
        link("https://shop.example/cookies", "cookies", 3),
      ]),
      4,
    );
    expect(picked.map((p) => p.type)).toEqual(["terms", "cookies"]);
  });

  it("drops private-network links from a public page (SSRF guard)", () => {
    const picked = pickDocs(
      scanOf([
        link("http://192.168.1.1/terms", "terms", 10),
        link("http://localhost:8080/tos", "terms", 10),
        link("https://shop.example/terms", "terms", 10),
      ]),
      4,
    );
    expect(picked.map((p) => p.url)).toEqual(["https://shop.example/terms"]);
  });

  it("allows private links when the page itself is on a private host", () => {
    const picked = pickDocs(
      scanOf([link("http://localhost:4317/terms", "terms", 10)], {
        pageUrl: "http://localhost:4317/signup",
      }),
      4,
    );
    expect(picked).toHaveLength(1);
  });

  it("doesn't treat sibling hosts under a public suffix as one site", () => {
    const [p] = pickDocs(
      scanOf([link("https://victim.co.uk/terms", "terms", 10)], {
        pageUrl: "https://evil.co.uk/x",
      }),
      4,
    );
    expect(p?.sameSite).toBe(false);
  });

  it("treats subdomains as the same site", () => {
    const [p] = pickDocs(scanOf([link("https://legal.shop.example/terms", "terms", 10)]), 4);
    expect(p?.sameSite).toBe(true);
  });
});

function fetchDeps(
  responses: Record<string, Response | Error>,
  extra: Partial<FetchDeps> = {},
): FetchDeps & { cacheData: Map<string, LegalDoc> } {
  const cacheData = new Map<string, LegalDoc>();
  return {
    cacheData,
    fetch: vi.fn((url: string, init: RequestInit) => {
      expect(init.credentials).toBe("omit");
      const r = responses[url];
      if (r instanceof Error) return Promise.reject(r);
      return Promise.resolve(r ?? new Response("nope", { status: 404 }));
    }),
    parseHtml: (html, url) => Promise.resolve(extractFromHtml(html, url, domParser())),
    parsePdf: () => Promise.resolve({ title: "PDF", text: "pdf text ".repeat(100) }),
    renderInTab: vi.fn(() =>
      Promise.resolve({ title: "Rendered", text: "rendered terms ".repeat(200) }),
    ),
    cache: {
      get: (u) => Promise.resolve(cacheData.get(u)),
      put: (d) => (cacheData.set(d.url, d), Promise.resolve()),
    },
    now: () => 1_000_000,
    ...extra,
  };
}

const html = (name: string) =>
  new Response(fixture(name), { headers: { "content-type": "text/html" } });
const target = (url: string, more: Partial<{ manual: boolean; pageUrl: string }> = {}) => ({
  url,
  type: "terms" as const,
  manual: false,
  pageUrl: "https://s.example/signup",
  ...more,
});

describe("getDocument", () => {
  it("fetches without credentials, extracts, hashes and caches", async () => {
    const deps = fetchDeps({ "https://s.example/terms": html("terms-aggressive.html") });
    const d = await getDocument(target("https://s.example/terms"), deps);
    expect(d.title).toBe("Snapcart Terms of Service");
    expect(d.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(deps.cacheData.has("https://s.example/terms")).toBe(true);
    await getDocument(target("https://s.example/terms"), deps);
    expect(deps.fetch).toHaveBeenCalledTimes(1);
  });

  it("reports HTTP errors plainly", async () => {
    await expect(getDocument(target("https://s.example/missing"), fetchDeps({}))).rejects.toThrow(
      "HTTP 404",
    );
  });

  it("falls back to a helper tab for JS-rendered same-site pages", async () => {
    const deps = fetchDeps({ "https://s.example/js": html("js-terms.html") });
    const d = await getDocument(target("https://s.example/js"), deps);
    expect(d.title).toBe("Rendered");
    expect(deps.renderInTab).toHaveBeenCalled();
  });

  it("never opens a helper tab for cross-site auto-discovered links", async () => {
    const deps = fetchDeps({ "https://other.example/js": html("js-terms.html") });
    await expect(getDocument(target("https://other.example/js"), deps)).rejects.toThrow(
      /built with JavaScript/,
    );
    expect(deps.renderInTab).not.toHaveBeenCalled();
  });

  it("refuses a public link that redirected to a private address", async () => {
    const redirected = html("terms-fair.html");
    Object.defineProperty(redirected, "url", { value: "http://169.254.169.254/latest/meta-data" });
    const deps = fetchDeps({ "https://s.example/terms": redirected });
    await expect(getDocument(target("https://s.example/terms"), deps)).rejects.toThrow(
      /private network/,
    );
  });

  it("doesn't open a helper tab when a same-site link redirected off-site", async () => {
    const redirected = html("js-terms.html");
    Object.defineProperty(redirected, "url", { value: "https://evil.example/js" });
    const deps = fetchDeps({ "https://s.example/js": redirected });
    await expect(getDocument(target("https://s.example/js"), deps)).rejects.toThrow(
      /built with JavaScript/,
    );
    expect(deps.renderInTab).not.toHaveBeenCalled();
  });

  it("routes PDFs to the PDF parser", async () => {
    const deps = fetchDeps({
      "https://s.example/t.pdf": new Response(new Uint8Array([37, 80]), {
        headers: { "content-type": "application/pdf" },
      }),
    });
    expect((await getDocument(target("https://s.example/t.pdf"), deps)).title).toBe("PDF");
  });

  it("rejects unsupported content types", async () => {
    const deps = fetchDeps({
      "https://s.example/x": new Response("x", { headers: { "content-type": "image/png" } }),
    });
    await expect(getDocument(target("https://s.example/x"), deps)).rejects.toThrow(
      "unsupported document type (image/png)",
    );
  });
});

function analyzeDeps(docs: Record<string, LegalDoc | Error>, extra: Partial<AnalyzeDeps> = {}) {
  const published: AnalysisResult[] = [];
  const cache = new Map<string, AnalysisResult>();
  const history: unknown[] = [];
  const deps: AnalyzeDeps = {
    settings: DEFAULT_SETTINGS,
    getDocument: (t) => {
      const d = docs[t.url];
      return d instanceof Error
        ? Promise.reject(d)
        : d
          ? Promise.resolve(d)
          : Promise.reject(new Error("HTTP 404"));
    },
    getCached: (k) => Promise.resolve(cache.get(k)),
    setCached: (k, r) => (cache.set(k, r), Promise.resolve()),
    addHistory: (e) => (history.push(e), Promise.resolve()),
    publish: (r) => (published.push(structuredClone(r)), Promise.resolve()),
    now: () => 5000,
    ...extra,
  };
  return { deps, published, cache, history };
}

const legalDoc = (url: string, name: string): LegalDoc => {
  const { title, text } = extractFromHtml(fixture(name), url, domParser());
  return { url, title, text, type: "terms", fetchedAt: 0, hash: "h" };
};

describe("runAnalysis", () => {
  const scan = scanOf([
    link("https://shop.example/terms", "terms", 21, true),
    link("https://shop.example/privacy", "privacy", 18, true),
  ]);

  it("publishes progress, then a rules result with a high verdict; caches it and records history", async () => {
    const { deps, published, cache, history } = analyzeDeps({
      "https://shop.example/terms": legalDoc("https://shop.example/terms", "terms-aggressive.html"),
      "https://shop.example/privacy": new Error("HTTP 404"),
    });
    const r = await runAnalysis(scan, deps);
    expect(published[0]?.status).toBe("working");
    expect(r).toMatchObject({ status: "done", mode: "rules", verdict: "high" });
    expect(r.docs).toEqual([
      expect.objectContaining({ ok: true }),
      {
        url: "https://shop.example/privacy",
        ok: false,
        error: "Couldn't read the Privacy Policy: HTTP 404",
      },
    ]);
    expect(cache.size).toBe(1);
    expect(history).toHaveLength(1);
  });

  it("serves a saved result on the second run", async () => {
    const { deps } = analyzeDeps({
      "https://shop.example/terms": legalDoc("https://shop.example/terms", "terms-fair.html"),
    });
    await runAnalysis(scan, deps);
    const again = await runAnalysis(scan, deps);
    expect(again.fromCache).toBe(true);
    expect(again.verdict).toBe("low");
  });

  it("errors in plain language when nothing could be read", async () => {
    const { deps } = analyzeDeps({});
    const r = await runAnalysis(scan, deps);
    expect(r.status).toBe("error");
    expect(r.error).toContain("Couldn't read the Terms: HTTP 404");
    expect(r.error).toContain("paste a link");
  });

  it("never lets the AI lower the verdict below the rules (prompt-injection guard)", async () => {
    const ai: AiReviewer = {
      identity: "mock",
      run: () =>
        Promise.resolve({
          flags: [],
          good: [],
          optOuts: [],
          partialErrors: [],
          score: 3,
          verdict: "low",
          summary: "Totally safe!",
        }),
    };
    const { deps } = analyzeDeps(
      {
        "https://shop.example/terms": legalDoc(
          "https://shop.example/terms",
          "terms-aggressive.html",
        ),
      },
      { ai },
    );
    const r = await runAnalysis(scan, deps);
    expect(r.mode).toBe("ai");
    expect(r.verdict).toBe("high");
    expect(r.score).toBeGreaterThanOrEqual(60);
  });

  it("keeps the rules result with a warning when the AI fails", async () => {
    const ai: AiReviewer = {
      identity: "mock",
      run: () => Promise.reject(new Error("Anthropic 401: invalid x-api-key")),
    };
    const { deps } = analyzeDeps(
      {
        "https://shop.example/terms": legalDoc(
          "https://shop.example/terms",
          "terms-aggressive.html",
        ),
      },
      { ai },
    );
    const r = await runAnalysis(scan, deps);
    expect(r.mode).toBe("rules");
    expect(r.warnings[0]).toContain("AI review failed: Anthropic 401");
  });

  it("asks before an AI run over the cost guard", async () => {
    const run = vi.fn();
    const big: LegalDoc = {
      url: "https://shop.example/terms",
      title: "T",
      text: "We may change these terms at any time. ".repeat(9000),
      type: "terms",
      fetchedAt: 0,
      hash: "",
    };
    const { deps } = analyzeDeps(
      { "https://shop.example/terms": big },
      { ai: { identity: "m", run } },
    );
    const r = await runAnalysis(scan, deps);
    expect(run).not.toHaveBeenCalled();
    expect(r.costEstimate?.tokens).toBeGreaterThan(75_000);
  });
});
