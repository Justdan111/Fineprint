import { chipLine } from "../../../core/gate";
import type { ChipState } from "../../../core/types";
import { button, h } from "./dom";

export interface ChipActions {
  openPanel: () => void;
  analyse: () => void;
  dismiss: () => void;
}

export function renderChip(
  chip: ChipState | null,
  expanded: boolean,
  toggle: () => void,
  a: ChipActions,
): HTMLElement {
  const state =
    !chip || chip.status === "idle" ? "idle" : chip.status === "done" ? chip.verdict : chip.status;
  const done = chip?.status === "done";
  const root = h("div", {
    class: `chip ${state}`,
    "data-testid": "fineprint-chip",
    "data-state": state,
    role: "region",
    "aria-label": "Fineprint",
  });

  const main = button("", "main", toggle, { "aria-expanded": String(expanded) });
  main.append(
    h("span", { class: "dot", "aria-hidden": "true" }),
    h("span", { class: "brand" }, "Fineprint"),
    h("span", { class: "line" }, chipLine(chip)),
  );
  root.append(
    main,
    button("×", "x", a.dismiss, {
      "aria-label": "Hide Fineprint on this page",
      title: "Hide on this page",
    }),
  );

  if (!expanded) return root;
  if (done && chip.top.length) {
    root.append(
      h(
        "ul",
        { class: "flags" },
        ...chip.top.map((f) =>
          h(
            "li",
            { class: f.severity },
            h("b", {}, f.title),
            h("div", { class: "plain" }, f.plain),
          ),
        ),
      ),
    );
  }
  const row = h("div", { class: "row" }, button("Full report", "cta", a.openPanel));
  if (!done && chip?.status !== "working")
    row.append(button("Check these terms", "cta ghost", a.analyse));
  root.append(row);
  return root;
}
