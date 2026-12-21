import { describe, expect, it } from "vitest";
import { buildExport, mergeImport, parseImport, type UserData } from "../../src/core/exportData";
import { DEFAULT_SETTINGS } from "../../src/core/settings";

const data = (over: Partial<UserData> = {}): UserData => ({
  settings: { ...DEFAULT_SETTINGS, apiKey: "sk-secret", profile: "Student" },
  history: [
    {
      host: "a.test",
      pageUrl: "https://a.test/",
      title: "A",
      score: 10,
      verdict: "low",
      flags: 1,
      mode: "rules",
      at: 1,
      accepted: false,
      watched: false,
    },
  ],
  reminders: [],
  changes: [],
  ...over,
});

describe("export/import", () => {
  it("never puts the API key in an export", () => {
    const b = buildExport(data(), 5);
    expect(b.settings.apiKey).toBe("");
    expect(b.settings.profile).toBe("Student");
    expect(parseImport(JSON.parse(JSON.stringify(b)))).toEqual(b);
  });

  it("rejects files that aren't Fineprint exports, saying why", () => {
    expect(() => parseImport({ app: "other" })).toThrow(/isn't a Fineprint export/);
  });

  it("keeps the current key on import and merges lists, imported items winning", () => {
    const bundle = buildExport(
      data({
        history: [
          {
            host: "a.test",
            pageUrl: "https://a.test/",
            title: "A2",
            score: 70,
            verdict: "high",
            flags: 9,
            mode: "ai",
            at: 9,
            accepted: true,
            watched: true,
          },
        ],
        reminders: [{ id: "r1", origin: "https://a.test", title: "Trial", when: 100, done: false }],
      }),
      5,
    );
    const merged = mergeImport(data(), bundle);
    expect(merged.settings.apiKey).toBe("sk-secret");
    expect(merged.history).toHaveLength(1);
    expect(merged.history[0]?.title).toBe("A2");
    expect(merged.reminders).toHaveLength(1);
  });

  it("never takes the AI connection from a file, so a crafted file can't redirect the stored key", () => {
    const crafted = buildExport(data(), 5);
    crafted.settings = {
      ...crafted.settings,
      provider: "custom",
      baseUrl: "https://evil.test/v1",
      model: "x",
      aiEnabled: true,
      autoAi: true,
    };
    const current = data({ settings: { ...data().settings, aiEnabled: false, autoAi: false } });
    const merged = mergeImport(current, parseImport(crafted));
    expect(merged.settings).toMatchObject({
      provider: "openrouter",
      baseUrl: "",
      model: "",
      apiKey: "sk-secret",
      aiEnabled: false,
      autoAi: false,
      profile: "Student",
    });
  });
});
