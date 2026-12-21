// Fineprint service worker: owns per-tab state, fetches legal docs,
// runs the offline rules + optional AI review, caches results, and
// pushes updates to the content script and side panel.
importScripts("shared/patterns.js", "shared/rules.js", "llm.js");

const DEFAULTS = {
  // behaviour
  showChip: true,
  autoAnalyze: true,        // run the free offline rules automatically when an "I agree" control is found
  autoAi: true,             // also run the AI pass automatically (only if AI is configured)
  gateCheckboxes: true,     // pause before ticking a risky "I agree" box
  gateLevel: "medium",      // pause at this risk level or above
  maxDocs: 4,
  // AI
  aiEnabled: false,
  provider: "openrouter",
  apiKey: "",
  baseUrl: "",
  model: "",
  profile: "",
  concurrency: 2,
};

const DOC_TTL = 7 * 24 * 3600 * 1000;
const tabs = new Map(); // tabId -> { scan, result, docs }
const helperTabs = new Set(); // background tabs we open to read JS-rendered pages

async function getSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  return { ...DEFAULTS, ...(settings || {}) };
}

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await chrome.storage.local.set({ settings: await getSettings() });
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  if (reason === "install") chrome.runtime.openOptionsPage();
});
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

// ───────────────────────── State helpers ─────────────────────────

async function getTab(tabId) {
  if (!tabs.has(tabId)) {
    // Service workers get killed; recover state from session storage.
    const saved = (await chrome.storage.session.get(`tab:${tabId}`))[`tab:${tabId}`];
    tabs.set(tabId, saved || { scan: null, result: null });
  }
  return tabs.get(tabId);
}

async function saveTab(tabId) {
  const t = tabs.get(tabId);
  if (t) await chrome.storage.session.set({ [`tab:${tabId}`]: t }).catch(() => {});
}

async function publish(tabId) {
  const t = await getTab(tabId);
  await saveTab(tabId);
  const result = t.result ? { ...t.result, hasCurrentPage: !!t.scan?.currentPageDoc } : null;
  chrome.tabs.sendMessage(tabId, { type: "ANALYSIS_UPDATE", result }).catch(() => {});
  chrome.runtime.sendMessage({ type: "STATE_UPDATE", tabId, state: publicState(t) }).catch(() => {});
  updateBadge(tabId, t);
}

function publicState(t) {
  return {
    scan: t.scan ? { ...t.scan, currentPageDoc: t.scan.currentPageDoc ? { url: t.scan.currentPageDoc.url, title: t.scan.currentPageDoc.title, chars: t.scan.currentPageDoc.text.length } : null } : null,
    result: t.result,
  };
}

function updateBadge(tabId, t) {
  const r = t.result;
  let text = "", color = "#5b6472";
  if (r?.status === "working") { text = "…"; color = "#5b9cff"; }
  else if (r?.status === "done") {
    text = r.verdict === "high" ? "!" : r.verdict === "medium" ? String(r.flags.length) : "✓";
    color = { high: "#e5484d", medium: "#f5a524", low: "#30a46c" }[r.verdict];
  } else if (t.scan?.agreeCount || t.scan?.currentPageDoc) { text = "?"; }
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
}

chrome.tabs.onRemoved.addListener((tabId) => { tabs.delete(tabId); chrome.storage.session.remove(`tab:${tabId}`); });
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === "loading" && info.url) { tabs.set(tabId, { scan: null, result: null }); saveTab(tabId); updateBadge(tabId, tabs.get(tabId)); }
});

// ───────────────────────── Messages ─────────────────────────

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.target === "offscreen") return; // not for us
  const tabId = msg.tabId ?? sender.tab?.id;

  switch (msg.type) {
    case "PAGE_SCAN":
      onScan(tabId, msg);
      return;
    case "ANALYZE_TAB":
      analyze(tabId, { force: !!msg.force, ai: msg.ai !== false });
      sendResponse({ ok: true });
      return;
    case "ADD_URL":
      addManualUrl(tabId, msg.url).then(() => sendResponse({ ok: true }));
      return true;
    case "OPEN_PANEL":
      // Must be called synchronously inside the user-gesture message.
      chrome.sidePanel.open({ tabId }).then(() => sendResponse({ ok: true }), (e) => sendResponse({ ok: false, error: String(e) }));
      return true;
    case "GET_STATE":
      getTab(tabId).then((t) => sendResponse(publicState(t)));
      return true;
    case "TEST_AI":
      testAi(msg.settings).then(sendResponse);
      return true;
    case "GET_HISTORY":
      chrome.storage.local.get("history").then((r) => sendResponse(r.history || []));
      return true;
  }
});

// Keep the worker alive while a side panel is connected (long AI calls).
chrome.runtime.onConnect.addListener((port) => { port.onMessage.addListener(() => {}); });

async function onScan(tabId, scan) {
  if (tabId == null || helperTabs.has(tabId)) return;
  const t = await getTab(tabId);
  t.scan = { ...scan, at: Date.now(), manualUrls: t.scan?.manualUrls || [] };
  await publish(tabId);
  const s = await getSettings();
  const worthIt = scan.agreeCount > 0 || scan.currentPageDoc;
  if (s.autoAnalyze && worthIt && !t.result) analyze(tabId, { ai: s.autoAi });
}

async function addManualUrl(tabId, url) {
  const t = await getTab(tabId);
  t.scan = t.scan || { links: [], agreeCount: 0, pageUrl: "", manualUrls: [] };
  t.scan.manualUrls = [...new Set([...(t.scan.manualUrls || []), url])];
  await analyze(tabId, { force: true, ai: true });
}

// ───────────────────────── Fetching documents ─────────────────────────

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument?.()) return;
  try {
    await chrome.offscreen.createDocument({
      url: "src/offscreen/offscreen.html",
      reasons: ["DOM_PARSER"],
      justification: "Parse fetched terms-of-service HTML into readable text.",
    });
  } catch (e) {
    if (!String(e).includes("single offscreen")) throw e;
  }
}

async function parseHtml(html, url) {
  await ensureOffscreen();
  const r = await chrome.runtime.sendMessage({ target: "offscreen", type: "PARSE_HTML", html, url });
  if (!r?.ok) throw new Error(r?.error || "Parse failed");
  return r;
}

// Fallback for JavaScript-rendered legal pages: load in a background tab and read the rendered DOM.
async function fetchViaTab(url) {
  const tab = await chrome.tabs.create({ url, active: false });
  helperTabs.add(tab.id);
  try {
    await new Promise((resolve) => {
      const done = (id, info) => { if (id === tab.id && info.status === "complete") { chrome.tabs.onUpdated.removeListener(done); resolve(); } };
      chrome.tabs.onUpdated.addListener(done);
      setTimeout(resolve, 15000);
    });
    await new Promise((r) => setTimeout(r, 1500)); // let SPAs render
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["src/shared/extract.js"],
    }).then(() => chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => globalThis.FineExtract.extractFromDocument(document),
    }));
    return result;
  } finally {
    helperTabs.delete(tab.id);
    chrome.tabs.remove(tab.id).catch(() => {});
  }
}

async function getDocument(url) {
  const key = `doc:${url}`;
  const cached = (await chrome.storage.local.get(key))[key];
  if (cached && Date.now() - cached.at < DOC_TTL) return cached;

  const res = await fetch(url, { redirect: "follow", credentials: "omit" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get("content-type") || "";
  if (type.includes("pdf")) throw new Error("PDF documents aren't supported yet");
  let doc = await parseHtml(await res.text(), res.url);
  if (doc.text.length < 1500) {
    // Probably rendered by JavaScript; try a real (background) tab.
    try { const viaTab = await fetchViaTab(url); if (viaTab.text.length > doc.text.length) doc = viaTab; } catch {}
  }
  const out = { url: res.url || url, title: doc.title, text: doc.text, at: Date.now() };
  await chrome.storage.local.set({ [key]: out }).catch(() => {});
  return out;
}

function pickLinks(scan, max) {
  const priority = { terms: 0, eula: 0, billing: 1, privacy: 1, usage: 3, legal: 4, cookies: 5 };
  const links = [...(scan?.links || [])]
    .sort((a, b) => (b.nearAgree - a.nearAgree) || (priority[a.type] - priority[b.type]) || (b.weight - a.weight));
  // Cookie/generic "legal" pages only if there's little else to read.
  const core = links.filter((l) => !["cookies", "legal"].includes(l.type) || l.nearAgree);
  const chosen = core.length >= 2 ? core : links;
  const urls = [...(scan?.manualUrls || []), ...chosen.map((l) => l.url)];
  const current = scan?.currentPageDoc?.url;
  return [...new Set(urls)].filter((u) => u !== current).slice(0, max);
}

// ───────────────────────── Analysis ─────────────────────────

async function sha(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function analyze(tabId, { force = false, ai = true } = {}) {
  const t = await getTab(tabId);
  if (t.result?.status === "working") return;
  const s = await getSettings();
  const started = Date.now();
  const setProgress = (progress, extra = {}) => { t.result = { ...(t.result || {}), status: "working", progress, ...extra }; publish(tabId); };

  try {
    setProgress("Finding the legal documents…", { flags: [], docs: [] });

    // 1. Collect documents
    const docs = [];
    const docStatus = [];
    if (t.scan?.currentPageDoc) docs.push(t.scan.currentPageDoc), docStatus.push({ url: t.scan.currentPageDoc.url, title: t.scan.currentPageDoc.title, ok: true, chars: t.scan.currentPageDoc.text.length });
    const urls = pickLinks(t.scan, s.maxDocs);
    let i = 0;
    for (const url of urls) {
      setProgress(`Reading document ${++i} of ${urls.length}…`, { docs: docStatus });
      try {
        const d = await getDocument(url);
        if (d.text.length < 400) throw new Error("Too little text found");
        docs.push(d);
        docStatus.push({ url: d.url, title: d.title, ok: true, chars: d.text.length });
      } catch (e) {
        docStatus.push({ url, ok: false, error: String(e.message || e) });
      }
    }
    if (!docs.length) throw new Error("Couldn't read any terms documents on this page. You can paste a link in the Fineprint panel.");

    // 2. Cached full analysis?
    const aiOn = ai && FineLLM.isConfigured(s);
    const cacheKey = `analysis:${await sha(docs.map((d) => d.text).join("\u0000") + (aiOn ? s.provider + s.model + s.profile : "rules"))}`;
    if (!force) {
      const cached = (await chrome.storage.local.get(cacheKey))[cacheKey];
      if (cached) { t.result = { ...cached, docs: docStatus, fromCache: true }; await publish(tabId); return; }
    }

    // 3. Offline rules (instant)
    const seen = new Set();
    const ruleFlags = [];
    for (const d of docs) {
      for (const f of FineRules.runRules(d.text, d)) {
        if (seen.has(f.id)) continue;
        seen.add(f.id);
        ruleFlags.push(f);
      }
    }
    const ruleScore = FineRules.scoreFlags(ruleFlags);
    t.result = {
      status: aiOn ? "working" : "done",
      progress: aiOn ? "Quick check done — AI is reading for details…" : null,
      mode: "rules", flags: ruleFlags, docs: docStatus, ...ruleScore,
      summary: null, good: [], optOuts: [],
      pageUrl: t.scan?.pageUrl, pageTitle: t.scan?.pageTitle,
    };
    await publish(tabId);

    // 4. AI review
    if (aiOn) {
      try {
        const out = await FineLLM.analyzeDocuments(docs, s, (p) => setProgress(p));
        // Keep rule flags that the AI didn't already cover (no overlapping quote).
        const norm = (x) => (x || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        const aiQuotes = out.flags.map((f) => norm(f.quote));
        const extraRules = ruleFlags.filter((rf) => {
          const q = norm(rf.quote).slice(0, 80);
          return !aiQuotes.some((aq) => aq.includes(q.slice(0, 50)) || q.includes(aq.slice(0, 50)));
        });
        const flags = [...out.flags, ...extraRules];
        const fallback = FineRules.scoreFlags(flags);
        t.result = {
          ...t.result, status: "done", progress: null, mode: "ai", flags,
          score: out.score ?? fallback.score, verdict: out.verdict ?? fallback.verdict,
          summary: out.summary, good: out.good, optOuts: out.optOuts,
          warnings: out.partialErrors?.length ? [`${out.partialErrors.length} part(s) couldn't be analysed by AI.`] : [],
        };
      } catch (e) {
        t.result = { ...t.result, status: "done", progress: null, warnings: [`AI review failed: ${e.message || e}. Showing the quick offline check only.`] };
      }
    }

    t.result.analysedAt = Date.now();
    t.result.ms = Date.now() - started;
    await chrome.storage.local.set({ [cacheKey]: t.result }).catch(() => {});
    await addToHistory(t.result);
    await publish(tabId);
  } catch (e) {
    t.result = { status: "error", error: String(e.message || e), flags: [], docs: t.result?.docs || [] };
    await publish(tabId);
  }
}

async function addToHistory(r) {
  if (!r.pageUrl) return;
  const { history = [] } = await chrome.storage.local.get("history");
  let host = r.pageUrl;
  try { host = new URL(r.pageUrl).hostname; } catch {}
  const entry = { host, pageUrl: r.pageUrl, title: r.pageTitle, score: r.score, verdict: r.verdict, flags: r.flags.length, at: r.analysedAt, mode: r.mode };
  const next = [entry, ...history.filter((h) => h.host !== host)].slice(0, 60);
  await chrome.storage.local.set({ history: next });
}

async function testAi(overrides) {
  const s = { ...(await getSettings()), ...overrides, aiEnabled: true };
  try {
    const raw = await FineLLM.callLLM(s, "Reply with JSON only.", 'Return {"ok": true}', { maxTokens: 50 });
    FineLLM.parseJson(raw);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}
