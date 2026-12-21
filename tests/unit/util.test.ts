import { describe, expect, it } from "vitest";
import { createStore, MAX_CACHE, memoryKV } from "../../src/core/storage";
import { gunzip, gzip } from "../../src/core/util/compress";
import { normalizeForMatch, textHash } from "../../src/core/util/hash";
import { pool } from "../../src/core/util/pool";
import { textFragmentUrl } from "../../src/core/util/textFragment";
import { defaultReminderTime, DAY_MS, inQuietHours, quietHoursEnd } from "../../src/core/util/time";
import { isPrivateHost } from "../../src/core/util/url";
import type { AnalysisResult, HistoryEntry } from "../../src/core/types";

describe("hash and compression", () => {
  it("normalises before hashing so whitespace churn isn't a change", async () => {
    expect(await textHash("Hello,  world")).toBe(await textHash("hello world"));
    expect(normalizeForMatch("It's “Quoted”!")).toBe("it s quoted");
  });
  it("round-trips gzip", async () => {
    const text = "terms ".repeat(1000);
    const gz = await gzip(text);
    expect(gz.size).toBeLessThan(text.length / 10);
    expect(await gunzip(gz)).toBe(text);
  });
});

describe("pool", () => {
  it("keeps order and limits concurrency", async () => {
    let active = 0,
      peak = 0;
    const out = await pool([1, 2, 3, 4, 5], 2, async (n) => {
      peak = Math.max(peak, ++active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10]);
    expect(peak).toBe(2);
  });
});

describe("textFragmentUrl", () => {
  it("uses a start,end range for long quotes and escapes dashes and commas", () => {
    expect(
      textFragmentUrl(
        "https://a.test/terms#top",
        "We may suspend or terminate your account at any time, for any reason.",
      ),
    ).toBe("https://a.test/terms#:~:text=We%20may%20suspend%20or,time%2C%20for%20any%20reason.");
    expect(textFragmentUrl("https://a.test/t", "auto-renew, monthly")).toBe(
      "https://a.test/t#:~:text=auto%2Drenew%2C%20monthly",
    );
  });
});

describe("time", () => {
  it("handles quiet hours that wrap midnight", () => {
    const q = { start: "22:00", end: "07:00" };
    expect(inQuietHours(q, new Date(2026, 0, 1, 23, 0))).toBe(true);
    expect(inQuietHours(q, new Date(2026, 0, 1, 6, 59))).toBe(true);
    expect(inQuietHours(q, new Date(2026, 0, 1, 12, 0))).toBe(false);
    expect(new Date(quietHoursEnd(q, new Date(2026, 0, 1, 23, 0))).getDate()).toBe(2);
  });
  it("defaults a reminder to a day before the period ends", () => {
    expect(defaultReminderTime(0, 7)).toBe(6 * DAY_MS);
    expect(defaultReminderTime(0, undefined)).toBe(7 * DAY_MS);
  });
});

describe("isPrivateHost", () => {
  it.each([
    "localhost",
    "127.0.0.1",
    "10.0.0.5",
    "192.168.1.1",
    "172.20.0.1",
    "169.254.169.254",
    "router.local",
    "[::1]",
    "[::]",
    "[::ffff:7f00:1]",
    "[::ffff:127.0.0.1]",
    "[::ffff:808:808]",
    "[::127.0.0.1]",
    "[64:ff9b::a00:1]",
    "[2002:c0a8:101::1]",
    "[2001:db8::1]",
    "[2001::1]",
    "[fe90::1]",
    "[fd12::1]",
    "[ff02::1]",
    "[100::1]",
    "224.0.0.1",
  ])("%s is private", (h) => {
    expect(isPrivateHost(h)).toBe(true);
  });
  it.each([
    "example.com",
    "8.8.8.8",
    "172.32.0.1",
    "[2606:4700::1111]",
    "[2002:808:808::1]",
    "fdroid.org",
    "[2606:4700::1111]",
    "[2002:808:808::1]",
  ])("%s is public", (h) => {
    expect(isPrivateHost(h)).toBe(false);
  });
});

describe("store", () => {
  const entry = (host: string, at = 1): HistoryEntry => ({
    host,
    pageUrl: `https://${host}/`,
    title: host,
    score: 10,
    verdict: "low",
    flags: 1,
    mode: "rules",
    at,
    accepted: false,
    watched: false,
  });

  it("dedupes history by host, newest first, keeping accepted/watched flags", async () => {
    const s = createStore(memoryKV());
    await s.addHistory({ ...entry("a.test"), accepted: true });
    await s.addHistory(entry("b.test"));
    await s.addHistory(entry("a.test", 2));
    const h = await s.getHistory();
    expect(h.map((x) => x.host)).toEqual(["a.test", "b.test"]);
    expect(h[0]?.accepted).toBe(true);
  });

  it("drops corrupt entries instead of losing the whole list", async () => {
    const s = createStore(memoryKV({ history: [entry("ok.test"), { host: 5 }] }));
    expect(await s.getHistory()).toHaveLength(1);
  });

  it("evicts the least recently used analysis past the cap", async () => {
    const kv = memoryKV();
    const s = createStore(kv);
    const r: AnalysisResult = {
      status: "done",
      mode: "rules",
      flags: [],
      docs: [],
      score: 0,
      verdict: "low",
      good: [],
      optOuts: [],
      warnings: [],
    };
    for (let i = 0; i <= MAX_CACHE; i++) await s.setCached(`analysis:${i}`, r);
    expect(kv.data["analysis:0"]).toBeUndefined();
    expect(await s.getCached(`analysis:${MAX_CACHE}`)).toBeDefined();
  });

  it("reads settings from the single settings key, migrating", async () => {
    const s = createStore(memoryKV({ settings: { profile: "Student" } }));
    expect((await s.getSettings()).profile).toBe("Student");
  });
});

describe("trailing-dot hostnames", () => {
  it("are as private as their dotless forms", async () => {
    const { isPrivateHost, sameSite } = await import("../../src/core/util/url");
    for (const h of ["localhost.", "router.lan.", "x.internal.", "127.0.0.1.", "printer.local.."])
      expect(isPrivateHost(h)).toBe(true);
    expect(isPrivateHost("example.com.")).toBe(false);
    expect(sameSite("https://shop.example./terms", "https://shop.example/signup")).toBe(true);
  });
});
