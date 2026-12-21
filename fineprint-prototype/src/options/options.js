const $ = (s) => document.querySelector(s);
const { PROVIDERS } = globalThis.FineLLM;
const BOOL = ["aiEnabled", "autoAnalyze", "autoAi", "showChip", "gateCheckboxes"];
const TEXT = ["profile", "provider", "apiKey", "model", "baseUrl", "gateLevel", "maxDocs"];

const HINTS = {
  anthropic: "Get a key at console.anthropic.com. Haiku is cheap and good at this; Sonnet is more thorough.",
  openai: "Get a key at platform.openai.com.",
  openrouter: "Free: create a key at openrouter.ai, then pick any model ending in “:free” (they change often — browse openrouter.ai/models?q=free).",
  ollama: "Free & fully private. Install Ollama, run `ollama pull llama3.1:8b`, then start it with OLLAMA_ORIGINS=chrome-extension://* ollama serve",
  custom: "Any OpenAI-compatible endpoint (LM Studio, Groq, Together, …). Base URL should end in /v1.",
};

for (const [id, p] of Object.entries(PROVIDERS)) {
  $("#provider").insertAdjacentHTML("beforeend", `<option value="${id}">${p.label}</option>`);
}

function syncProviderUi() {
  const id = $("#provider").value;
  const p = PROVIDERS[id];
  $("#model").placeholder = p.model || "model name";
  $("#baseUrl").placeholder = p.baseUrl || "https://…/v1";
  $("#keyRow").style.display = id === "ollama" ? "none" : "";
  $("#providerHint").textContent = HINTS[id] || "";
  $("#aiFields").classList.toggle("off", !$("#aiEnabled").checked);
}

function collect() {
  const s = {};
  BOOL.forEach((k) => (s[k] = $("#" + k).checked));
  TEXT.forEach((k) => (s[k] = $("#" + k).value.trim()));
  s.maxDocs = Math.max(1, Math.min(8, parseInt(s.maxDocs, 10) || 4));
  return s;
}

async function load() {
  const { settings = {} } = await chrome.storage.local.get("settings");
  BOOL.forEach((k) => ($("#" + k).checked = !!settings[k]));
  TEXT.forEach((k) => ($("#" + k).value = settings[k] ?? ""));
  syncProviderUi();
}

$("#provider").onchange = syncProviderUi;
$("#aiEnabled").onchange = syncProviderUi;

$("#save").onclick = async () => {
  const { settings = {} } = await chrome.storage.local.get("settings");
  await chrome.storage.local.set({ settings: { ...settings, ...collect() } });
  $("#saved").textContent = "Saved ✓";
  setTimeout(() => ($("#saved").textContent = ""), 2000);
};

$("#test").onclick = async () => {
  $("#testResult").textContent = "Testing…";
  const r = await chrome.runtime.sendMessage({ type: "TEST_AI", settings: collect() });
  $("#testResult").innerHTML = r.ok ? `<span class="ok">Connected ✓</span>` : `<span class="bad">${r.error.replace(/</g, "&lt;")}</span>`;
};

$("#clear").onclick = async () => {
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith("doc:") || k.startsWith("analysis:") || k === "history");
  await chrome.storage.local.remove(keys);
  $("#saved").textContent = `Cleared ${keys.length} saved item(s)`;
};

load();
