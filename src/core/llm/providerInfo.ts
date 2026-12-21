import type { ProviderId, Settings } from "../types";

export interface ProviderInfo {
  label: string;
  baseUrl: string;
  model: string;
  needsKey: boolean;
  help: string;
}

export const PROVIDER_INFO: Record<ProviderId, ProviderInfo> = {
  anthropic: {
    label: "Anthropic (Claude)",
    baseUrl: "https://api.anthropic.com",
    model: "claude-haiku-5-5",
    needsKey: true,
    help: "Paid. Haiku is quick and cheap for this; Sonnet reads more carefully.",
  },
  openai: {
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-5-mini",
    needsKey: true,
    help: "Paid. Any chat model works.",
  },
  openrouter: {
    label: "OpenRouter (has free models)",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "meta-llama/llama-3.3-70b-instruct:free",
    needsKey: true,
    help: "Free models end in :free. Their names change often, so check openrouter.ai/models and paste the current one into Model.",
  },
  ollama: {
    label: "Ollama (local, free, private)",
    baseUrl: "http://localhost:11434/v1",
    model: "llama3.1:8b",
    needsKey: false,
    help: "Runs on your computer. Start it with OLLAMA_ORIGINS=chrome-extension://* ollama serve, or it will refuse the extension.",
  },
  custom: {
    label: "Other OpenAI-compatible API",
    baseUrl: "",
    model: "",
    needsKey: false,
    help: "LM Studio, Groq, Together and similar. The base URL usually ends in /v1.",
  },
};

export function effectiveBaseUrl(s: Pick<Settings, "provider" | "baseUrl">): string {
  return (s.baseUrl.trim() || PROVIDER_INFO[s.provider].baseUrl).replace(/\/+$/, "");
}

export function effectiveModel(s: Pick<Settings, "provider" | "model">): string {
  return s.model.trim() || PROVIDER_INFO[s.provider].model;
}

/** Why AI can't run with these settings, or null when it can. */
export function aiConfigProblem(s: Settings): string | null {
  const info = PROVIDER_INFO[s.provider];
  if (info.needsKey && !s.apiKey.trim()) return `${info.label} needs an API key.`;
  if (!effectiveBaseUrl(s)) return "Add the base URL of your API.";
  if (!effectiveModel(s)) return "Add a model name.";
  try {
    const u = new URL(effectiveBaseUrl(s));
    if (u.protocol !== "https:" && u.protocol !== "http:")
      return "The base URL must start with https:// or http://.";
  } catch {
    return "The base URL isn't a valid link.";
  }
  return null;
}
