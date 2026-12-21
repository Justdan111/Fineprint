import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, migrateSettings, validateSettings } from "../../src/core/settings";

describe("migrateSettings", () => {
  it("returns defaults for nothing stored", () => {
    expect(migrateSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(migrateSettings("garbage")).toEqual(DEFAULT_SETTINGS);
  });

  it("migrates the v0 prototype shape onto v1 defaults", () => {
    const v0 = {
      showChip: false,
      autoAnalyze: true,
      autoAi: false,
      gateCheckboxes: true,
      gateLevel: "high",
      maxDocs: 3,
      aiEnabled: true,
      provider: "ollama",
      apiKey: "",
      baseUrl: "",
      model: "llama3.1:8b",
      profile: "Freelance designer",
      concurrency: 2,
    };
    const s = migrateSettings(v0);
    expect(s.schemaVersion).toBe(1);
    expect(s.provider).toBe("ollama");
    expect(s.profile).toBe("Freelance designer");
    expect(s.gateLevel).toBe("high");
    expect(s.watchFrequency).toBe("daily");
    expect(s.gateClickwrap).toBe(false);
  });

  it("repairs one bad field without losing the others", () => {
    const s = migrateSettings({ apiKey: "sk-keep", gateLevel: "extreme", maxDocs: 99 });
    expect(s.apiKey).toBe("sk-keep");
    expect(s.gateLevel).toBe("medium");
    expect(s.maxDocs).toBe(4);
  });

  it("drops unknown keys", () => {
    expect(migrateSettings({ evil: 1 })).not.toHaveProperty("evil");
  });
});

describe("validateSettings", () => {
  it("accepts defaults and rejects bad quiet hours with a readable error", () => {
    expect(validateSettings(DEFAULT_SETTINGS).ok).toBe(true);
    const r = validateSettings({
      ...DEFAULT_SETTINGS,
      quietHours: { start: "25:00", end: "07:00" },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("quietHours");
  });
});
