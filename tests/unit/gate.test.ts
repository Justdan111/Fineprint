import { describe, expect, it } from "vitest";
import { chipLine, isCheckingClick, shouldGate } from "../../src/core/gate";
import type { ChipState, ContentSettings } from "../../src/core/types";

const settings: ContentSettings = {
  showChip: true,
  gateCheckboxes: true,
  gateClickwrap: false,
  gateLevel: "medium",
};
const chip = (verdict: ChipState["verdict"], status: ChipState["status"] = "done"): ChipState => ({
  status,
  mode: "rules",
  verdict,
  score: 70,
  flagCount: 5,
  highCount: 2,
  top: [],
});

describe("isCheckingClick", () => {
  it("input clicked: .checked has already flipped", () => {
    expect(
      isCheckingClick({
        isNativeInput: true,
        targetIsInput: true,
        checked: true,
        ariaChecked: null,
      }),
    ).toBe(true);
    expect(
      isCheckingClick({
        isNativeInput: true,
        targetIsInput: true,
        checked: false,
        ariaChecked: null,
      }),
    ).toBe(false);
  });
  it("label clicked: .checked hasn't flipped yet", () => {
    expect(
      isCheckingClick({
        isNativeInput: true,
        targetIsInput: false,
        checked: false,
        ariaChecked: null,
      }),
    ).toBe(true);
    expect(
      isCheckingClick({
        isNativeInput: true,
        targetIsInput: false,
        checked: true,
        ariaChecked: null,
      }),
    ).toBe(false);
  });
  it("role=checkbox uses aria-checked", () => {
    expect(
      isCheckingClick({
        isNativeInput: false,
        targetIsInput: false,
        checked: false,
        ariaChecked: "false",
      }),
    ).toBe(true);
    expect(
      isCheckingClick({
        isNativeInput: false,
        targetIsInput: false,
        checked: false,
        ariaChecked: "true",
      }),
    ).toBe(false);
  });
});

describe("shouldGate", () => {
  it("pauses checkboxes at or above the threshold", () => {
    expect(
      shouldGate({ kind: "checkbox", settings, chip: chip("high"), acknowledged: false }),
    ).toBe(true);
    expect(
      shouldGate({ kind: "checkbox", settings, chip: chip("medium"), acknowledged: false }),
    ).toBe(true);
    expect(shouldGate({ kind: "checkbox", settings, chip: chip("low"), acknowledged: false })).toBe(
      false,
    );
  });
  it("pauses when nothing has been analysed yet", () => {
    expect(shouldGate({ kind: "checkbox", settings, chip: null, acknowledged: false })).toBe(true);
    expect(
      shouldGate({ kind: "checkbox", settings, chip: chip("low", "working"), acknowledged: false }),
    ).toBe(true);
  });
  it("never pauses after Accept anyway, or when switched off", () => {
    expect(shouldGate({ kind: "checkbox", settings, chip: chip("high"), acknowledged: true })).toBe(
      false,
    );
    expect(
      shouldGate({
        kind: "checkbox",
        settings: { ...settings, gateCheckboxes: false },
        chip: chip("high"),
        acknowledged: false,
      }),
    ).toBe(false);
  });
  it("leaves clickwrap buttons alone unless enabled", () => {
    expect(
      shouldGate({ kind: "clickwrap", settings, chip: chip("high"), acknowledged: false }),
    ).toBe(false);
    expect(
      shouldGate({
        kind: "clickwrap",
        settings: { ...settings, gateClickwrap: true },
        chip: chip("high"),
        acknowledged: false,
      }),
    ).toBe(true);
  });
});

describe("chipLine", () => {
  it("summarises the state in one line", () => {
    expect(chipLine(null)).toBe("Terms found. Check them before you agree.");
    expect(chipLine(chip("high"))).toBe("High risk: 5 clauses flagged, 2 serious");
    expect(chipLine({ ...chip("low", "error"), error: "Couldn't read the Terms: HTTP 404" })).toBe(
      "Couldn't read the Terms: HTTP 404",
    );
  });
});
