import { describe, expect, it } from "vitest";
import {
  ADD_URL,
  dispatch,
  envelope,
  GET_STATE,
  handle,
  handlerMap,
  OPEN_PANEL,
  PARSE_HTML,
  unwrapReply,
} from "../../src/core/messages";

const sender = { fromExtensionPage: true };

describe("message dispatch", () => {
  const handlers = handlerMap([
    handle(GET_STATE, ({ tabId }) => ({ scan: null, result: tabId === 1 ? null : null })),
    handle(ADD_URL, () => {
      throw new Error("Couldn't read the Privacy Policy: HTTP 404");
    }),
  ]);

  it("routes a valid message and the reply round-trips through the response schema", async () => {
    const reply = await dispatch(handlers, "background", envelope(GET_STATE, { tabId: 1 }), sender);
    expect(unwrapReply(GET_STATE, reply)).toEqual({ scan: null, result: null });
  });

  it("ignores messages addressed to another role, so the right receiver answers", () => {
    expect(
      dispatch(handlers, "background", envelope(PARSE_HTML, { html: "", url: "" }), sender),
    ).toBeNull();
  });

  it("ignores messages that aren't Fineprint envelopes", () => {
    expect(dispatch(handlers, "background", { type: "GET_STATE" }, sender)).toBeNull();
  });

  it("rejects invalid payloads with a readable error", async () => {
    const bad = {
      __fp: 1,
      type: "ADD_URL",
      to: "background",
      payload: { tabId: 1, url: "javascript:alert(1)" },
    };
    const reply = await dispatch(handlers, "background", bad, sender);
    expect(reply).toMatchObject({ ok: false });
    expect(() => unwrapReply(ADD_URL, reply)).toThrow(/Invalid ADD_URL/);
  });

  it("turns handler errors into plain-language replies", async () => {
    const reply = await dispatch(
      handlers,
      "background",
      envelope(ADD_URL, { tabId: 1, url: "https://x.test/privacy" }),
      sender,
    );
    expect(() => unwrapReply(ADD_URL, reply)).toThrow("Couldn't read the Privacy Policy: HTTP 404");
  });

  it("calls handlers synchronously so sidePanel.open stays inside the user gesture", () => {
    let calledSync = false;
    const map = handlerMap([handle(OPEN_PANEL, () => ((calledSync = true), { ok: true }))]);
    void dispatch(map, "background", envelope(OPEN_PANEL, {}), sender);
    expect(calledSync).toBe(true);
  });

  it("rejects a reply that doesn't match the response schema", () => {
    expect(() => unwrapReply(GET_STATE, { ok: true, data: { scan: 5 } })).toThrow(
      /Invalid GET_STATE reply/,
    );
  });
});
