import { describe, expect, it } from "vitest";
import {
  changeNotification,
  digestNotification,
  reminderNotification,
  siteName,
} from "../../src/core/reminders";
import type { Flag, LegalDoc, WatchedSite } from "../../src/core/types";
import { DAY_MS } from "../../src/core/util/time";
import { checkSites, MAX_DOCS_PER_RUN, type CheckDeps } from "../../src/core/watch/checkChanges";
import {
  deltaSummary,
  diffDocs,
  directionOf,
  ELLIPSIS,
  flagDelta,
} from "../../src/core/watch/diff";
import { summarize, watchDocs } from "../../src/core/watch/watchlist";
import { fixtureText } from "./helpers";

const f = (id: string, severity: Flag["severity"] = "high"): Flag => ({
  id,
  source: "rules",
  category: "Disputes",
  severity,
  title: id === "arbitration" ? "Forced arbitration" : id,
  plain: "p",
});

describe("diffDocs", () => {
  it("diffs paragraphs, with word-level detail inside a lightly edited one", () => {
    const before = "Intro.\n\nRefunds are available within 30 days of purchase.\n\nOutro.";
    const after = "Intro.\n\nRefunds are available within 14 days of purchase.\n\nOutro.";
    const d = diffDocs(before, after);
    expect(d.pairs).toEqual([
      {
        before: "Refunds are available within 30 days of purchase.",
        after: "Refunds are available within 14 days of purchase.",
      },
    ]);
    expect(d.parts.filter((p) => p.type === "added").map((p) => p.text)).toEqual(["14"]);
    expect(d.parts.filter((p) => p.type === "removed").map((p) => p.text)).toEqual(["30"]);
  });

  it("shows a mostly rewritten paragraph as old then new, not interleaved words", () => {
    const d = diffDocs(
      "If you have a problem, contact support first.",
      "Any dispute will be resolved through binding arbitration.",
    );
    expect(d.parts.map((p) => p.type)).toEqual(["removed", "same", "added"]);
  });

  it("shows added and removed paragraphs whole, and collapses distant context", () => {
    const paras = Array.from({ length: 8 }, (_, i) => `Paragraph number ${i}.`);
    const after = [...paras.slice(0, 7), "A brand new paragraph.", paras[7] ?? ""];
    const d = diffDocs(paras.join("\n\n"), after.join("\n\n"));
    expect(d.parts.find((p) => p.type === "added")?.text).toBe("A brand new paragraph.");
    const shown = d.parts.map((p) => p.text).join("");
    expect(shown).toContain(ELLIPSIS);
    expect(shown).not.toContain("Paragraph number 2.");
    expect(shown).toContain("Paragraph number 6.");
    const removed = diffDocs("Keep.\n\nGone soon.", "Keep.");
    expect(removed.parts.find((p) => p.type === "removed")?.text).toBe("Gone soon.");
    expect(removed.pairs).toEqual([{ before: "Gone soon.", after: "" }]);
  });
  it("finds the arbitration changes between the v1 and v2 fixtures", async () => {
    const d = diffDocs(await fixtureText("terms-v1.html"), await fixtureText("terms-v2.html"));
    expect(d.pairs.length).toBeGreaterThan(0);
    expect(
      d.parts
        .filter((p) => p.type === "added")
        .map((p) => p.text)
        .join(" "),
    ).toMatch(/arbitration/i);
  });
});

describe("flag delta and direction", () => {
  it("reports new, removed and severity changes by rule id", () => {
    const d = flagDelta([f("a"), f("b", "low")], [f("b", "medium"), f("arbitration")]);
    expect(d.added.map((x) => x.id)).toEqual(["arbitration"]);
    expect(d.removed.map((x) => x.id)).toEqual(["a"]);
    expect(d.severityChanges).toEqual([{ id: "b", from: "low", to: "medium" }]);
    expect(directionOf(d)).toBe("worse");
    expect(deltaSummary(d)).toMatch(/New: forced arbitration\. No longer there: a\./);
  });
  it("is better when clauses only disappear, unknown when none move", () => {
    expect(directionOf(flagDelta([f("a")], []))).toBe("better");
    const none = flagDelta([f("a")], [f("a")]);
    expect(directionOf(none)).toBe("unknown");
    expect(deltaSummary(none)).toMatch(/none of the clauses/);
  });
});

describe("checkSites", () => {
  const doc = (text: string, url = "https://shop.test/terms"): LegalDoc => ({
    url,
    title: "Terms",
    type: "terms",
    text,
    fetchedAt: 0,
    hash: "",
  });
  async function site(texts: string[]): Promise<WatchedSite> {
    return watchDocs(
      undefined,
      {
        origin: "https://shop.test",
        title: "Shop",
        acceptedAt: 1,
        pageUrl: "https://shop.test/signup",
      },
      texts.map((t, i) => doc(t, `https://shop.test/d${i}`)),
      1,
    );
  }
  const deps = (
    serve: (url: string) => string,
    extra: Partial<CheckDeps> = {},
  ): CheckDeps & { fetched: string[] } => {
    const fetched: string[] = [];
    return {
      fetched,
      fetchDoc: (d) => {
        fetched.push(d.url);
        return Promise.resolve(doc(serve(d.url), d.url));
      },
      now: () => 1000,
      pause: () => Promise.resolve(),
      ...extra,
    };
  };

  it("does nothing for an unchanged document, but records the check", async () => {
    const s = await site(["We may end your account at any time."]);
    const r = await checkSites(
      [s],
      deps(() => "We may end your account at any time."),
    );
    expect(r.changes).toEqual([]);
    expect(r.sites[0]?.lastCheckedAt).toBe(1000);
    expect(r.sites[0]?.docs[0]?.versions).toHaveLength(1);
  });

  it("updates the hash silently for a cosmetic change", async () => {
    const s = await site(["Last updated: January 5, 2026\n\nTerms text here."]);
    const r = await checkSites(
      [s],
      deps(() => "Last updated: March 1, 2026\n\nTerms text here."),
    );
    expect(r.changes).toEqual([]);
    expect(r.sites[0]?.docs[0]?.versions).toHaveLength(1);
    expect(r.sites[0]?.docs[0]?.versions[0]?.hash).not.toBe(s.docs[0]?.versions[0]?.hash);
    expect(r.sites[0]?.unreadChanges).toBe(0);
  });

  it("records a real change with diff, flag delta and a new version (max 3 kept)", async () => {
    const v1 = await fixtureText("terms-v1.html");
    const v2 = await fixtureText("terms-v2.html");
    let s = await site([v1]);
    const r = await checkSites(
      [s],
      deps(() => v2),
    );
    const c = r.changes[0];
    expect(c?.direction).toBe("worse");
    expect(c?.addedFlags.map((x) => x.id)).toEqual(
      expect.arrayContaining(["arbitration", "class-waiver"]),
    );
    expect(c?.diff.length).toBeGreaterThan(0);
    expect(r.sites[0]?.unreadChanges).toBe(1);
    s = r.sites[0] as WatchedSite;
    for (const t of ["v3 text one.", "v4 text two.", "v5 text three."])
      s = (
        await checkSites(
          [s],
          deps(() => t),
        )
      ).sites[0] as WatchedSite;
    expect(s.docs[0]?.versions).toHaveLength(3);
  });

  it("uses the AI verdict and notes, but never lets it hide a worse rule delta", async () => {
    const s = await site(["Disputes go to court."]);
    const review = () =>
      Promise.resolve({
        direction: "better" as const,
        summary: "AI says fine.",
        notableChanges: ["x"],
      });
    const r = await checkSites(
      [s],
      deps(() => "Any dispute shall be resolved by binding arbitration.", { review }),
    );
    expect(r.changes[0]).toMatchObject({
      direction: "worse",
      summary: "AI says fine.",
      notableChanges: ["x"],
    });
    const s2 = await site(["Some neutral wording."]);
    const r2 = await checkSites(
      [s2],
      deps(() => "Some other neutral wording entirely.", { review }),
    );
    expect(r2.changes[0]?.direction).toBe("better");
  });

  it("checks at most 10 documents per run, oldest-checked sites first", async () => {
    const sites = await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        site(["a.", "b.", "c."]).then((x) => ({
          ...x,
          origin: `https://s${i}.test`,
          lastCheckedAt: 10 - i,
        })),
      ),
    );
    const d = deps(() => "a.");
    const r = await checkSites(sites, d);
    expect(r.checked).toBe(MAX_DOCS_PER_RUN);
    expect(r.sites.find((x) => x.origin === "https://s3.test")?.lastCheckedAt).toBe(1000);
    // The site cut off part-way is not marked checked, so it goes first next time.
    expect(r.sites.filter((x) => x.lastCheckedAt === 1000)).toHaveLength(3);
  });

  it("reports fetch errors in plain words and keeps going", async () => {
    const s = await site(["a.", "b."]);
    const r = await checkSites([s], {
      ...deps(() => "a."),
      fetchDoc: (d) =>
        d.url.endsWith("d0")
          ? Promise.reject(new Error("HTTP 500"))
          : Promise.resolve(doc("b.", d.url)),
    });
    expect(r.errors[0]).toMatch(/Shop: couldn't re-read the terms \(HTTP 500\)/i);
    expect(r.checked).toBe(2);
  });

  it("counts a change the rules notice even if the text filter calls it cosmetic", async () => {
    // Only a date line differs to the filter, but the new line adds an arbitration clause.
    const s = await site(["Last updated: January 5, 2026\n\nTerms text here."]);
    const r = await checkSites(
      [s],
      deps(() => "Last updated: binding arbitration applies to all disputes.\n\nTerms text here."),
    );
    expect(r.changes).toHaveLength(1);
  });

  it("keeps the page each document was found on, for redirect checks", async () => {
    const s = await site(["a."]);
    expect(s.docs[0]?.pageUrl).toBe("https://shop.test/signup");
  });

  it("summaries carry no blobs", async () => {
    const sum = summarize(await site(["a."]));
    expect(JSON.stringify(sum)).not.toContain("textGz");
    expect(sum.docs[0]).toMatchObject({ versions: 1, lastFetchedAt: 1 });
  });
});

describe("notification texts", () => {
  const now = new Date("2026-06-01T09:00:00").getTime();
  it("names the site and says when the trial converts", () => {
    expect(siteName("https://www.acme.com")).toBe("Acme");
    const n = reminderNotification(
      { id: "r", origin: "https://acme.com", title: "Free trial ends", when: now, done: false },
      now,
    );
    expect(n.message).toBe("Your Acme free trial converts tomorrow. Manage it here: acme.com");
  });
  it("leads with 'Worse for you' and the new clause", () => {
    const n = changeNotification(
      {
        id: "c",
        origin: "https://spotify.com",
        docUrl: "u",
        detectedAt: now,
        direction: "worse",
        summary: "s",
        addedFlags: [f("arbitration")],
        removedFlags: [],
        severityChanges: [],
        diff: [],
        read: false,
      },
      "Spotify",
      "terms",
    );
    expect(n.title).toMatch(/^Spotify updated its terms/i);
    expect(n.message).toBe("⚠ Worse for you: new forced arbitration.");
  });
  it("digest summarises the week, or stays quiet", () => {
    expect(digestNotification({ changes: [], reminders: [], checked: [] }, now)).toBeNull();
    const d = digestNotification(
      {
        changes: [],
        reminders: [{ id: "r", origin: "o", title: "t", when: now + 2 * DAY_MS, done: false }],
        checked: [],
      },
      now,
    );
    expect(d?.message).toBe("1 reminder in the next 7 days.");
  });
});
