// OpenAI-compatible mock LLM for unit-free e2e runs: never a real key (brief).
// POST /v1/chat/completions answers by prompt kind (map, reduce, diff, test).
// GET /__requests lists what it received; GET /__reset clears it;
// GET /__mode?map=badjson makes the next map reply invalid, to exercise the retry.
import { createServer, type IncomingMessage } from "node:http";

export const MOCK_SUMMARY =
  "Mock summary: you give up the right to sue in court, and they can share your data.";
export const PARAPHRASED_QUOTE =
  "They may hand your details to partners whenever they feel like it.";

interface Msg {
  role: string;
  content: string;
}
const log: { kind: string; auth: string | null; cookie: string | null; chars: number }[] = [];
let badJsonOnce = false;
/** Store screenshots: realistic wording instead of "Mock …" (GET /__mode?style=store). */
let storeStyle = false;
const STORE_SUMMARY =
  "Signing up means disputes go to a private arbitrator instead of a court, you give up joining class actions, and your personal data can be sold to partners. The free trial becomes a paid plan unless you cancel.";

function body(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let s = "";
    req.on("data", (c: Buffer) => (s += c.toString()));
    req.on("end", () => {
      resolve(s);
    });
  });
}

function kindOf(system: string): "map" | "reduce" | "diff" | "test" {
  if (system.startsWith("You review terms")) return "map";
  if (system.startsWith("You summarise")) return "reduce";
  if (system.startsWith("You compare")) return "diff";
  return "test";
}

/** First sentence of the excerpt mentioning arbitration, copied exactly: a verified quote. */
function verbatimQuote(user: string): string {
  const excerpt = /<excerpt>\n([\s\S]*?)\n<\/excerpt>/.exec(user)?.[1] ?? user;
  // Split on line breaks too, so a heading ("Disputes") never joins the next sentence.
  const sentences = excerpt.split(/(?<=[.!?])\s+|\n+/);
  const hit =
    sentences.find((s) => /arbitration/i.test(s)) ?? sentences.find((s) => s.length > 40) ?? "";
  return hit.trim().slice(0, 300);
}

function reply(kind: string, messages: Msg[]): string {
  const user = messages.filter((m) => m.role === "user").at(-1)?.content ?? "";
  if (kind === "map") {
    if (badJsonOnce && !user.includes("wasn't valid JSON")) {
      badJsonOnce = false;
      return "Sure! Here are the flags: {flags: oops";
    }
    return JSON.stringify({
      flags: [
        {
          title: "Disputes go to private arbitration",
          category: "Disputes",
          severity: "high",
          quote: verbatimQuote(user),
          plain: "You can't take them to court; an arbitrator they pick decides.",
          longTerm: "If something goes wrong years from now, your options are limited.",
          action: "Look for an opt-out window and use it.",
          common: true,
        },
        {
          title: "Shares your details with partners",
          category: "Your data",
          severity: "medium",
          quote: PARAPHRASED_QUOTE,
          plain: "Your details can go to partner companies.",
          common: false,
        },
      ],
      good: ["You can delete your account at any time"],
    });
  }
  if (kind === "reduce") {
    // Wrapped in a code fence with prose, as real models do: the parser must cope.
    return `Here you go:\n\`\`\`json\n${JSON.stringify({ score: 72, verdict: "high", summary: storeStyle ? STORE_SUMMARY : MOCK_SUMMARY, optOuts: ["Opt out of arbitration by email within 30 days"] })}\n\`\`\``;
  }
  if (kind === "diff") {
    return JSON.stringify({
      direction: "worse",
      summary: storeStyle
        ? "Disputes now go to private arbitration instead of court, and you can no longer join a class action."
        : "Mock diff: the new version adds binding arbitration and a class-action waiver.",
      notableChanges: ["Disputes now go to arbitration", "You can no longer join a class action"],
    });
  }
  return JSON.stringify({ ok: true });
}

export function startMockLlm(port: number) {
  return createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://localhost:${port}`);
    // The extension calls from a chrome-extension:// origin.
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-headers", "*");
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    if (url.pathname === "/__requests")
      return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(log));
    if (url.pathname === "/__reset") {
      log.length = 0;
      badJsonOnce = false;
      storeStyle = false;
      return res.writeHead(200).end("ok");
    }
    if (url.pathname === "/__mode") {
      badJsonOnce = url.searchParams.get("map") === "badjson";
      storeStyle = url.searchParams.get("style") === "store";
      return res.writeHead(200).end("ok");
    }
    if (req.method === "POST" && url.pathname.endsWith("/chat/completions")) {
      void body(req).then((raw) => {
        const parsed = JSON.parse(raw) as { messages: Msg[] };
        const system = parsed.messages.find((m) => m.role === "system")?.content ?? "";
        const kind = kindOf(system);
        log.push({
          kind,
          auth: req.headers.authorization ?? null,
          cookie: req.headers.cookie ?? null,
          chars: raw.length,
        });
        const content = reply(kind, parsed.messages);
        res.writeHead(200, { "content-type": "application/json" }).end(
          JSON.stringify({
            id: "mock",
            object: "chat.completion",
            choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
          }),
        );
      });
      return;
    }
    res.writeHead(404).end("not found");
  }).listen(port, () => {
    console.log(`mock LLM on http://localhost:${port}`);
  });
}

if (process.argv[1]?.endsWith("server.ts")) startMockLlm(Number(process.argv[2] ?? 4318));
