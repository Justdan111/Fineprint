import { VERDICT_LABEL } from "../../../core/gate";
import type { ChipState } from "../../../core/types";
import { button, h } from "./dom";

export interface GateActions {
  accept: () => void;
  openPanel: () => void;
  analyse: () => void;
  cancel: () => void;
}

/** The pause before "I agree" (spec §4.5). Rebuilt when the analysis updates while it's open. */
export function renderGate(chip: ChipState | null, a: GateActions): HTMLElement {
  const done = chip?.status === "done";
  const working = chip?.status === "working";
  const body: (Node | string)[] = [h("p", { class: "who" }, "Fineprint, before you agree")];

  if (done) {
    body.push(
      h(
        "h2",
        { class: `verdict ${chip.verdict}`, id: "fp-gate-title" },
        VERDICT_LABEL[chip.verdict],
      ),
      h(
        "p",
        { class: "score" },
        `Risk score ${chip.score} out of 100, ${chip.flagCount} clauses flagged`,
      ),
    );
    if (chip.summary) body.push(h("p", { class: "summary" }, chip.summary));
    body.push(
      h(
        "ul",
        { class: "flags" },
        ...chip.top.map((f) =>
          h(
            "li",
            { class: f.severity },
            h("b", {}, f.title),
            h("div", { class: "plain" }, f.longTerm ?? f.plain),
          ),
        ),
      ),
    );
  } else {
    body.push(
      h(
        "h2",
        { class: "verdict", id: "fp-gate-title" },
        working ? "Still reading the terms" : "These terms haven't been checked",
      ),
      h(
        "p",
        { class: "note" },
        working
          ? `${chip.progress ?? "Working…"} This usually takes a few seconds.`
          : "Fineprint can read them now and show you what you'd be agreeing to.",
      ),
    );
  }

  const row = h("div", { class: "row" });
  if (done) row.append(button("Full report", "cta", a.openPanel));
  else if (!working) row.append(button("Check them first", "cta", a.analyse));
  row.append(button("Accept anyway", "cta ghost", a.accept, { "data-testid": "fineprint-accept" }));
  body.push(row);

  const card = h(
    "div",
    {
      class: "card",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "fp-gate-title",
      "data-testid": "fineprint-gate",
    },
    ...body,
  );
  const overlay = h("div", { class: "gate" }, card);
  overlay.addEventListener("click", (e) => {
    if (e.isTrusted && e.target === overlay) a.cancel();
  });
  overlay.addEventListener("keydown", (e) => {
    if (e.isTrusted && e.key === "Escape") a.cancel();
  });
  return overlay;
}
