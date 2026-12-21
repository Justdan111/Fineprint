// Provider adapters (spec §4.4): Anthropic's Messages API, and the OpenAI-compatible
// chat API used by OpenAI, OpenRouter, Ollama and custom endpoints. fetch is injected.
import type { Settings } from "../types";
import { effectiveBaseUrl, effectiveModel, PROVIDER_INFO } from "./providerInfo";

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

export interface LlmCall {
  system: string;
  messages: ChatMessage[];
  maxTokens: number;
}

export const OLLAMA_ORIGINS_HINT =
  "Ollama refused the request. Start it with OLLAMA_ORIGINS=chrome-extension://* ollama serve so it accepts requests from the extension (see the README).";

export function buildRequest(s: Settings, call: LlmCall): { url: string; init: RequestInit } {
  const base = effectiveBaseUrl(s);
  const model = effectiveModel(s);
  // credentials: "omit" everywhere: no cookies to any provider (spec §8).
  if (s.provider === "anthropic") {
    return {
      url: `${base}/v1/messages`,
      init: {
        method: "POST",
        credentials: "omit",
        headers: {
          "content-type": "application/json",
          "x-api-key": s.apiKey,
          "anthropic-version": "2023-06-01",
          // Required for calls made straight from a browser context (spec §7.7).
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model,
          max_tokens: call.maxTokens,
          system: call.system,
          messages: call.messages,
        }),
      },
    };
  }
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (s.apiKey) headers.authorization = `Bearer ${s.apiKey}`;
  if (s.provider === "openrouter") headers["X-Title"] = "Fineprint";
  const messages = [{ role: "system", content: call.system }, ...call.messages];
  // OpenAI's current models take max_completion_tokens and only the default temperature;
  // the other OpenAI-compatible servers still expect max_tokens.
  const body =
    s.provider === "openai"
      ? { model, messages, max_completion_tokens: call.maxTokens }
      : { model, messages, max_tokens: call.maxTokens, temperature: 0 };
  return {
    url: `${base}/chat/completions`,
    init: { method: "POST", credentials: "omit", headers, body: JSON.stringify(body) },
  };
}

function textOf(provider: Settings["provider"], data: unknown): string {
  if (provider === "anthropic") {
    const content = (data as { content?: { type?: string; text?: string }[] }).content;
    return Array.isArray(content)
      ? content.map((c) => (c.type === "text" ? (c.text ?? "") : "")).join("")
      : "";
  }
  const choices = (data as { choices?: { message?: { content?: unknown } }[] }).choices;
  const content = choices?.[0]?.message?.content;
  return typeof content === "string" ? content : "";
}

/** Turns an HTTP failure into a sentence the user can act on. */
export function describeHttpError(s: Settings, status: number, body: string): string {
  const name = PROVIDER_INFO[s.provider].label;
  if (s.provider === "ollama" && status === 403) return OLLAMA_ORIGINS_HINT;
  if (status === 401 || status === 403)
    return `${name} rejected the API key (HTTP ${status}). Check it in the settings.`;
  if (status === 404)
    return `${name} returned HTTP 404: check the model name and base URL. ${body.slice(0, 160)}`.trim();
  if (status === 429)
    return `${name} is rate-limiting requests (HTTP 429). Wait a minute, or pick another model.`;
  return `${name} returned HTTP ${status}: ${body.slice(0, 200)}`.trim();
}

export async function callLLM(s: Settings, call: LlmCall, fetchFn: FetchFn): Promise<string> {
  const { url, init } = buildRequest(s, call);
  let res: Response;
  try {
    res = await fetchFn(url, init);
  } catch {
    throw new Error(
      s.provider === "ollama"
        ? `Couldn't reach Ollama at ${effectiveBaseUrl(s)}. Is it running? ${OLLAMA_ORIGINS_HINT}`
        : `Couldn't reach ${PROVIDER_INFO[s.provider].label} at ${effectiveBaseUrl(s)}. Check your connection and the base URL.`,
    );
  }
  if (!res.ok) throw new Error(describeHttpError(s, res.status, await res.text().catch(() => "")));
  const data: unknown = await res.json().catch(() => null);
  const text = textOf(s.provider, data);
  if (!text) throw new Error(`${PROVIDER_INFO[s.provider].label} returned an empty answer.`);
  return text;
}
