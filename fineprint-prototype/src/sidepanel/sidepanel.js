// Side panel: shows the full report for the active tab.
const $ = (s) => document.querySelector(s);
const app = $("#app");
let tabId = null;
let state = null;
let filter = "all";

// Keep the service worker alive while the panel is open (long AI calls).
const port = chrome.runtime.connect({ name: "sidepanel" });
setInterval(() => port.postMessage({ ping: 1 }), 20000);

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SEV_ORDER = { high: 0, medium: 1, low: 2 };
const VERDICT = { high: "High risk", medium: "Some risk", low: "Looks fair" };
const COLOR = { high: "var(--high)", medium: "var(--medium)", low: "var(--low)" };

// ?tab=<id> pins the panel to a tab (handy when opening this page directly for debugging).
const pinnedTab = Number(new URLSearchParams(location.search).get("tab")) || null;

async function loadActiveTab() {
  const [tab] = pinnedTab ? [await chrome.tabs.get(pinnedTab)] : await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id ?? null;
  let host = "";
  try { host = new URL(tab.url).hostname; } catch {}
  $("#site").textContent = host || tab?.title || "";
  state = tabId != null ? await chrome.runtime.sendMessage({ type: "GET_STATE", tabId }) : null;
  render();
  loadHistory();
}

chrome.tabs.onActivated.addListener(loadActiveTab);
chrome.tabs.onUpdated.addListener((id, info) => { if (id === tabId && info.status === "complete") loadActiveTab(); });
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "STATE_UPDATE" && msg.tabId === tabId) { state = msg.state; render(); if (msg.state.result?.status === "done") loadHistory(); }
});

$("#rerun").onclick = () => tabId != null && chrome.runtime.sendMessage({ type: "ANALYZE_TAB", tabId, force: true });
$("#settings").onclick = () => chrome.runtime.openOptionsPage();
$("#manualForm").onsubmit = (e) => {
  e.preventDefault();
  const url = $("#url").value.trim();
  if (url && tabId != null) chrome.runtime.sendMessage({ type: "ADD_URL", tabId, url });
  $("#url").value = "";
};

function textFragmentLink(url, quote) {
  // Chrome "scroll to text" link: opens the doc and highlights the clause.
  const words = (quote || "").replace(/\s+/g, " ").trim().split(" ");
  if (words.length < 4) return url;
  const start = encodeURIComponent(words.slice(0, 6).join(" ")).replace(/-/g, "%2D");
  const end = words.length > 12 ? "," + encodeURIComponent(words.slice(-4).join(" ")).replace(/-/g, "%2D") : "";
  return `${url.split("#")[0]}#:~:text=${start}${end}`;
}

function render() {
  const r = state?.result;
  const scan = state?.scan;

  if (!r) {
    const found = scan?.links?.length || scan?.currentPageDoc;
    app.innerHTML = `
      <div class="card empty">
        <div class="big">${found ? "📜" : "🔍"}</div>
        <p>${found
          ? `Found ${scan.links.length} legal link${scan.links.length === 1 ? "" : "s"}${scan.currentPageDoc ? " and this page looks like a legal document" : ""}.`
          : "No terms or sign-up agreement detected on this page yet."}</p>
        ${found ? `<button class="btn" id="go">Analyse now</button>` : `<button class="btn ghost" id="rescan">Scan page again</button>`}
      </div>
      ${found ? `<div class="card"><h3>Found on this page</h3><ul class="docs">${[
        ...(scan.currentPageDoc ? [`<li>• This page (${esc(scan.currentPageDoc.title)})</li>`] : []),
        ...scan.links.map((l) => `<li>• ${esc(l.text || l.url)} <span class="meta">${esc(l.type)}${l.nearAgree ? " · next to “I agree”" : ""}</span></li>`),
      ].join("")}</ul></div>` : ""}`;
    $("#go")?.addEventListener("click", () => chrome.runtime.sendMessage({ type: "ANALYZE_TAB", tabId }));
    $("#rescan")?.addEventListener("click", () => chrome.tabs.sendMessage(tabId, { type: "RESCAN" }).catch(() => {}));
    return;
  }

  if (r.status === "error") {
    app.innerHTML = `<div class="card"><p class="err">${esc(r.error)}</p>${docsList(r.docs)}</div>`;
    return;
  }

  const flags = [...(r.flags || [])].sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || (a.common === false ? -1 : 1));
  const counts = { high: 0, medium: 0, low: 0 };
  flags.forEach((f) => counts[f.severity]++);
  const visible = filter === "all" ? flags : flags.filter((f) => f.severity === filter);

  const byCat = {};
  visible.forEach((f) => (byCat[f.category] ||= []).push(f));

  const working = r.status === "working";
  const hasScore = typeof r.score === "number";

  app.innerHTML = `
    ${working ? `<div class="card status"><div class="spinner"></div><div>${esc(r.progress || "Working…")}</div></div>` : ""}
    ${hasScore ? `
    <div class="card">
      <div class="score">
        <div class="ring" style="--p:${r.score};--c:${COLOR[r.verdict]}"><div>${r.score}<small>/100</small></div></div>
        <div>
          <div class="verdict ${r.verdict}">${VERDICT[r.verdict]}</div>
          <div class="meta">${flags.length} clause${flags.length === 1 ? "" : "s"} flagged · ${counts.high} serious · ${r.mode === "ai" ? "AI review" : "quick offline check"}${r.fromCache ? " · saved result" : ""}</div>
        </div>
      </div>
      ${r.summary ? `<p class="summary">${esc(r.summary)}</p>` : ""}
      ${r.mode !== "ai" && !working ? `<div class="upsell">This is the free offline check — it spots common gotcha clauses. <a href="#" id="setupAi">Turn on AI review</a> (free options available) for clause-by-clause explanations tailored to you.</div>` : ""}
      ${(r.warnings || []).map((w) => `<p class="warn">⚠ ${esc(w)}</p>`).join("")}
    </div>` : ""}

    ${flags.length ? `
    <div class="filters">
      ${["all", "high", "medium", "low"].map((k) => `<button data-f="${k}" class="${filter === k ? "on" : ""}">${k === "all" ? `All ${flags.length}` : `${k[0].toUpperCase() + k.slice(1)} ${counts[k]}`}</button>`).join("")}
    </div>
    ${Object.entries(byCat).map(([cat, list]) => `<h3>${esc(cat)}</h3>${list.map(flagCard).join("")}`).join("")}`
    : hasScore && !working ? `<div class="card empty"><div class="big">✅</div><p>Nothing worrying found in the documents we could read.</p></div>` : ""}

    ${r.optOuts?.length ? `<div class="card"><h3>Things you can switch off</h3><ul class="plain">${r.optOuts.map((o) => `<li>${esc(o)}</li>`).join("")}</ul></div>` : ""}
    ${r.good?.length ? `<div class="card"><h3>In your favour</h3><ul class="plain">${r.good.map((o) => `<li>${esc(o)}</li>`).join("")}</ul></div>` : ""}
    ${r.docs?.length ? `<div class="card"><h3>Documents read</h3>${docsList(r.docs)}</div>` : ""}
    <p class="meta" style="padding:0 4px">Fineprint is a reading aid, not legal advice. Always check the original wording for anything important.</p>
  `;

  app.querySelectorAll(".filters button").forEach((b) => (b.onclick = () => { filter = b.dataset.f; render(); }));
  $("#setupAi")?.addEventListener("click", (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); });
}

function flagCard(f) {
  const link = f.docUrl && f.quote ? textFragmentLink(f.docUrl, f.quote) : null;
  return `
    <div class="flag ${f.severity}">
      <div class="top">
        <span class="tag sev">${f.severity}</span>
        ${f.common === false ? `<span class="tag unusual">unusual</span>` : f.common === true ? `<span class="tag">common</span>` : ""}
        <span class="tag">${f.source === "ai" ? "AI" : "rule"}</span>
        ${f.source === "ai" && f.verified === false ? `<span class="tag" title="The AI's quote couldn't be matched exactly in the document — double-check it.">quote unverified</span>` : ""}
        <span class="title">${esc(f.title)}</span>
      </div>
      <p>${esc(f.plain)}</p>
      ${f.longTerm ? `<p class="lt"><b>Long run:</b> ${esc(f.longTerm)}</p>` : ""}
      ${f.action ? `<p class="act"><b>What you can do:</b> ${esc(f.action)}</p>` : ""}
      ${f.quote ? `<details><summary>The actual wording${f.docTitle ? ` · ${esc(f.docTitle.slice(0, 50))}` : ""}</summary>
        <blockquote>${esc(f.quote)}</blockquote>
        ${link ? `<a class="doclink" href="${esc(link)}" target="_blank" rel="noopener">Show it in the document ↗</a>` : ""}
      </details>` : ""}
    </div>`;
}

function docsList(docs = []) {
  return `<ul class="docs">${docs.map((d) => `<li title="${esc(d.url)}">${d.ok ? `<span class="ok">✓</span>` : `<span class="bad">✗</span>`} ${esc(d.title || d.url)} ${d.ok ? `<span class="meta">· ${Math.round((d.chars || 0) / 1000)}k chars</span>` : `<span class="meta">· ${esc(d.error)}</span>`}</li>`).join("")}</ul>`;
}

async function loadHistory() {
  const h = await chrome.runtime.sendMessage({ type: "GET_HISTORY" });
  $("#history").innerHTML = (h || []).slice(0, 20).map((e) =>
    `<li><span><span class="dot ${e.verdict || ""}"></span>${esc(e.host)}</span><span>${e.score ?? "–"}/100</span></li>`).join("") || "<li>Nothing yet.</li>";
}

loadActiveTab();
