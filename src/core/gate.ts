// "Before you agree" gate decisions (spec §4.5), kept pure for unit tests.
import type { AgreeKind } from "./detect";
import { atLeast } from "./score";
import type { ChipState, ContentSettings } from "./types";

/**
 * Is this click ticking the box (rather than unticking it)?
 * In a capture listener, a click on the <input> itself has already flipped .checked;
 * a click on its <label> hasn't yet (spec §4.5, §7.2). role=checkbox widgets expose aria-checked.
 */
export function isCheckingClick(opts: {
  isNativeInput: boolean;
  targetIsInput: boolean;
  checked: boolean;
  ariaChecked: string | null;
}): boolean {
  if (!opts.isNativeInput) return opts.ariaChecked !== "true";
  return opts.targetIsInput ? opts.checked : !opts.checked;
}

export function shouldGate(opts: {
  kind: AgreeKind;
  settings: ContentSettings;
  chip: ChipState | null;
  acknowledged: boolean;
}): boolean {
  const { kind, settings, chip, acknowledged } = opts;
  if (acknowledged) return false;
  if (kind === "checkbox" ? !settings.gateCheckboxes : !settings.gateClickwrap) return false;
  // Not analysed yet (or still working): pause and offer to check first.
  if (!chip || chip.status !== "done") return true;
  return atLeast(chip.verdict, settings.gateLevel);
}

export const VERDICT_LABEL = { high: "High risk", medium: "Some risk", low: "Low risk" } as const;

export function chipLine(chip: ChipState | null): string {
  if (!chip || chip.status === "idle") return "Terms found. Check them before you agree.";
  if (chip.status === "working") return chip.progress ?? "Reading the fine print…";
  if (chip.status === "error") return chip.error ?? "Couldn't check these terms.";
  const n = chip.flagCount;
  const serious = chip.highCount ? `, ${chip.highCount} serious` : "";
  return `${VERDICT_LABEL[chip.verdict]}: ${n} clause${n === 1 ? "" : "s"} flagged${serious}`;
}
