// Fineprint content script
// 1. Finds links to legal documents and "I agree" controls on the page.
// 2. Tells the background worker, which fetches + analyses the documents.
// 3. Shows a small chip with the result, and (optionally) pauses you
//    before you tick a risky "I agree" box.
(() => {
  if (window.__fineprintLoaded) return;
  window.__fineprintLoaded = true;

  const { classifyLink, legaleseScore, AGREE_CONTEXT, AGREE_VERB, COOKIE_ONLY } = globalThis.FinePatterns;
  const { extractFromDocument } = globalThis.FineExtract;

  let settings = { showChip: true, gateCheckboxes: true, gateLevel: "medium" };
  let lastSignature = "";
  let result = null;            // latest analysis result from background
  let acknowledged = false;     // user chose "accept anyway" on this page
  let dismissed = false;        // user closed the chip on this page
  const agreeControls = new Set();

  // ───────────────────────── Detection ─────────────────────────

  function textOf(el, max = 300) {
    return (el?.textContent || "").replace(/\s+/g, " ").trim().slice(0, max);
  }

  function labelFor(input) {
    const bits = [];
    if (input.id) {
      const l = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
      if (l) bits.push(textOf(l));
    }
    const wrap = input.closest("label");
    if (wrap) bits.push(textOf(wrap));
    if (input.getAttribute("aria-label")) bits.push(input.getAttribute("aria-label"));
    const by = input.getAttribute("aria-labelledby");
    if (by) by.split(/\s+/).forEach((id) => bits.push(textOf(document.getElementById(id))));
    // Fall back to nearby text (checkbox + sibling span pattern).
    if (!bits.join("").trim()) bits.push(textOf(input.parentElement), textOf(input.parentElement?.parentElement));
    return bits.join(" ").slice(0, 400);
  }

  function isVisible(el) {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return (r.width > 0 || r.height > 0) && s.visibility !== "hidden" && s.display !== "none";
  }

  function looksLikeCookieBanner(text) {
    return COOKIE_ONLY.test(text) && !/\b(terms|conditions|agreement|eula)\b/i.test(text);
  }

  function findAgreeControls() {
    const found = [];

    // a) Checkboxes whose label mentions terms/privacy/etc.
    document.querySelectorAll("input[type='checkbox'], [role='checkbox']").forEach((cb) => {
      const label = labelFor(cb);
      if (AGREE_CONTEXT.test(label) && !looksLikeCookieBanner(label)) found.push({ el: cb, kind: "checkbox", label });
    });

    // b) Buttons like "I agree" / "Accept" next to legal links,
    //    and submit buttons under "By signing up you agree to our Terms".
    document.querySelectorAll("button, input[type='submit'], [role='button'], a.button, a.btn").forEach((btn) => {
      const t = (btn.value || textOf(btn, 80)).trim();
      if (!t || t.length > 60) return;
      const container = btn.closest("form, [role='dialog'], dialog, section, div") || btn.parentElement;
      const ctx = textOf(container, 1500);
      if (looksLikeCookieBanner(ctx)) return;
      const verbOnButton = /\b(agree|accept)\b/i.test(t);
      const clickwrap = AGREE_VERB.test(ctx) && AGREE_CONTEXT.test(ctx) && /\b(sign\s*up|register|create|continue|join|get\s+started|submit|next)\b/i.test(t);
      if ((verbOnButton && AGREE_CONTEXT.test(ctx)) || clickwrap) found.push({ el: btn, kind: "button", label: t });
    });

    return found.filter((f) => isVisible(f.el));
  }

  function findLegalLinks(agree) {
    const agreeContainers = agree.map((a) => a.el.closest("form, [role='dialog'], dialog") || a.el.parentElement);
    const seen = new Map();
    document.querySelectorAll("a[href]").forEach((a) => {
      let url;
      try { url = new URL(a.getAttribute("href"), location.href); } catch { return; }
      if (!/^https?:$/.test(url.protocol)) return;
      url.hash = "";
      const cls = classifyLink(textOf(a, 120), url.pathname + url.search);
      if (!cls) return;
      const nearAgree = agreeContainers.some((c) => c && c.contains(a));
      const weight = cls.weight + (nearAgree ? 10 : 0) + (url.origin === location.origin ? 1 : 0);
      const key = url.href;
      const prev = seen.get(key);
      if (!prev || prev.weight < weight) seen.set(key, { url: key, text: textOf(a, 80), type: cls.type, weight, nearAgree });
    });
    return [...seen.values()].sort((a, b) => b.weight - a.weight).slice(0, 6);
  }

  function detectTermsPage() {
    const path = location.pathname + " " + document.title;
    const urlish = /(terms|tos|conditions|privacy|eula|legal|agreement|policy)/i.test(path);
    if (!urlish) return null;
    const { title, text } = extractFromDocument(document);
    if (text.length < 2500) return null;
    if (legaleseScore(text) < 4) return null;
    return { url: location.href.split("#")[0], title: title || document.title, text, type: "current-page" };
  }

  function scan() {
    const agree = findAgreeControls();
    const links = findLegalLinks(agree);
    const termsPage = detectTermsPage();

    agreeControls.clear();
    agree.forEach((a) => {
      agreeControls.add(a.el);
      a.el.setAttribute("data-fineprint", a.kind);
    });

    const signature = JSON.stringify([links.map((l) => l.url), agree.length, !!termsPage]);
    if (signature === lastSignature) return;
    lastSignature = signature;

    chrome.runtime.sendMessage({
      type: "PAGE_SCAN",
      pageUrl: location.href.split("#")[0],
      pageTitle: document.title,
      links,
      agreeCount: agree.length,
      checkboxCount: agree.filter((a) => a.kind === "checkbox").length,
      currentPageDoc: termsPage,
    }).catch(() => {});

    if (settings.showChip && (agree.length || termsPage)) renderChip();
  }

  // ───────────────────────── UI (shadow DOM) ─────────────────────────

  let host, shadow;
  function ensureHost() {
    if (host) return;
    host = document.createElement("fineprint-root");
    host.style.cssText = "all: initial; position: fixed; z-index: 2147483646; inset: auto 16px 16px auto;";
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${CSS_TEXT}</style><div class="wrap"></div>`;
    document.documentElement.appendChild(host);
  }

  const SEV_LABEL = { high: "High risk", medium: "Some risk", low: "Low risk" };

  function topFlags(n = 3) {
    if (!result?.flags) return [];
    const order = { high: 0, medium: 1, low: 2 };
    return [...result.flags].sort((a, b) => order[a.severity] - order[b.severity]).slice(0, n);
  }

  function renderChip(expanded = false) {
    if (dismissed) return;
    ensureHost();
    const wrap = shadow.querySelector(".wrap");
    let state = "idle", line = "Terms detected — tap to review before you accept";
    if (result?.status === "working") { state = "working"; line = result.progress || "Reading the fine print…"; }
    else if (result?.status === "error") { state = "error"; line = result.error || "Couldn't analyse these terms"; }
    else if (result?.status === "done") {
      state = result.verdict;
      const highs = result.flags.filter((f) => f.severity === "high").length;
      line = `${SEV_LABEL[result.verdict]} · ${result.flags.length} clause${result.flags.length === 1 ? "" : "s"} flagged${highs ? ` (${highs} serious)` : ""}`;
    }
    const flagsHtml = expanded && result?.status === "done"
      ? `<ul class="flags">${topFlags(4).map((f) => `<li><span class="pill ${f.severity}">${f.severity}</span><b>${esc(f.title)}</b><div class="plain">${esc(f.plain)}</div></li>`).join("")}</ul>`
      : "";
    wrap.innerHTML = `
      <div class="chip ${state}" part="chip">
        <button class="main" title="Fineprint">
          <span class="dot"></span><span class="brand">Fineprint</span><span class="line">${esc(line)}</span>
        </button>
        <button class="x" title="Hide for this page" aria-label="Hide">×</button>
        ${flagsHtml}
        ${expanded ? `<div class="row"><button class="cta open">Full report</button>${result?.status !== "done" && result?.status !== "working" ? `<button class="cta ghost analyse">Analyse now</button>` : ""}</div>` : ""}
      </div>`;
    wrap.querySelector(".main").onclick = () => renderChip(!expanded);
    wrap.querySelector(".x").onclick = () => { dismissed = true; host.remove(); host = null; };
    wrap.querySelector(".open")?.addEventListener("click", openPanel);
    wrap.querySelector(".analyse")?.addEventListener("click", () => chrome.runtime.sendMessage({ type: "ANALYZE_TAB" }));
  }

  function openPanel() {
    chrome.runtime.sendMessage({ type: "OPEN_PANEL" }).then((r) => {
      if (!r?.ok) toast("Click the Fineprint icon in your toolbar to see the full report.");
    }).catch(() => toast("Click the Fineprint icon in your toolbar to see the full report."));
  }

  function toast(msg) {
    ensureHost();
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    shadow.appendChild(t);
    setTimeout(() => t.remove(), 4000);
  }

  // ───────────────────────── Gate before "I agree" ─────────────────────────

  const LEVELS = { low: 0, medium: 1, high: 2 };

  function shouldGate() {
    if (!settings.gateCheckboxes || acknowledged) return false;
    if (!result || result.status !== "done") return true; // not analysed yet: offer to wait
    return LEVELS[result.verdict] >= LEVELS[settings.gateLevel];
  }

  document.addEventListener("click", (e) => {
    const cb = e.target.closest?.("[data-fineprint='checkbox']") ||
      (e.target.closest?.("label") && e.target.closest("label").querySelector("[data-fineprint='checkbox']"));
    if (!cb || !agreeControls.has(cb)) return;
    // A click on the <input> itself has already toggled .checked by the time we see it;
    // a click on its <label> (or a role=checkbox widget) hasn't yet.
    const isChecking = cb.matches("input")
      ? (e.target === cb ? cb.checked : !cb.checked)
      : cb.getAttribute("aria-checked") !== "true";
    if (!isChecking || !shouldGate()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    showGate(cb);
  }, true);

  function showGate(cb) {
    ensureHost();
    shadow.querySelector(".gate")?.remove();
    const g = document.createElement("div");
    g.className = "gate";
    const done = result?.status === "done";
    const working = result?.status === "working";
    g.innerHTML = `
      <div class="card" role="dialog" aria-label="Fineprint check">
        <div class="brand big">Fineprint · before you agree</div>
        ${done ? `<div class="verdict ${result.verdict}">${SEV_LABEL[result.verdict]} — score ${result.score}/100</div>
          ${result.summary ? `<p class="summary">${esc(result.summary)}</p>` : ""}
          <ul class="flags">${topFlags(4).map((f) => `<li><span class="pill ${f.severity}">${f.severity}</span><b>${esc(f.title)}</b><div class="plain">${esc(f.longTerm || f.plain)}</div></li>`).join("")}</ul>`
        : working ? `<p>Still reading the terms (${esc(result.progress || "working")}). Give it a few seconds, or accept now.</p>`
        : `<p>These terms haven't been checked yet.</p>`}
        <div class="row">
          ${done ? `<button class="cta open">Full report</button>` : working ? `` : `<button class="cta analyse">Check them first</button>`}
          <button class="cta ghost accept">Accept anyway</button>
        </div>
      </div>`;
    shadow.appendChild(g);
    g.querySelector(".accept").onclick = () => { acknowledged = true; g.remove(); cb.click(); };
    g.querySelector(".open")?.addEventListener("click", () => { openPanel(); g.remove(); });
    g.querySelector(".analyse")?.addEventListener("click", () => { chrome.runtime.sendMessage({ type: "ANALYZE_TAB" }); g.remove(); renderChip(true); });
    g.addEventListener("click", (e) => { if (e.target === g) g.remove(); });
  }

  // ───────────────────────── Messages ─────────────────────────

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === "ANALYSIS_UPDATE") {
      result = msg.result;
      const gateOpen = shadow?.querySelector(".gate");
      if (settings.showChip && (agreeControls.size || msg.result?.hasCurrentPage) && !gateOpen) renderChip(host && !!shadow.querySelector(".flags"));
    }
    if (msg.type === "RESCAN") { lastSignature = ""; scan(); sendResponse({ ok: true }); }
  });

  // ───────────────────────── Boot ─────────────────────────

  chrome.storage.local.get("settings").then(({ settings: s }) => {
    settings = { ...settings, ...(s || {}) };
    scan();
    // Re-scan when SPAs swap in sign-up modals etc.
    let t;
    new MutationObserver(() => { clearTimeout(t); t = setTimeout(scan, 1200); })
      .observe(document.body, { childList: true, subtree: true });
  });

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  const CSS_TEXT = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    .chip { background: #111418; color: #f2f4f7; border-radius: 14px; box-shadow: 0 8px 30px rgba(0,0,0,.25); max-width: 360px; padding: 4px; position: relative; font-size: 13px; line-height: 1.35; }
    .main { all: unset; cursor: pointer; display: flex; align-items: center; gap: 8px; padding: 8px 28px 8px 10px; }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: #8a94a6; flex: none; }
    .working .dot { background: #5b9cff; animation: pulse 1s infinite alternate; }
    .high .dot { background: #ff5a5f; } .medium .dot { background: #ffb020; } .low .dot { background: #2ecc71; } .error .dot { background: #8a94a6; }
    @keyframes pulse { to { opacity: .35; } }
    .brand { font-weight: 700; letter-spacing: .2px; }
    .brand.big { font-size: 15px; margin-bottom: 8px; }
    .line { color: #c7ccd6; }
    .x { all: unset; cursor: pointer; position: absolute; top: 6px; right: 10px; color: #8a94a6; font-size: 16px; }
    .flags { list-style: none; margin: 6px 0; padding: 0 8px; display: grid; gap: 8px; }
    .flags li { background: #1b2027; border-radius: 10px; padding: 8px 10px; }
    .plain { color: #b6bcc8; margin-top: 3px; font-size: 12.5px; }
    .pill { display: inline-block; font-size: 10.5px; text-transform: uppercase; font-weight: 700; border-radius: 6px; padding: 1px 6px; margin-right: 6px; }
    .pill.high { background: #ff5a5f22; color: #ff7b7f; } .pill.medium { background: #ffb02022; color: #ffc457; } .pill.low { background: #2ecc7122; color: #5fe39a; }
    .row { display: flex; gap: 8px; padding: 6px 8px 8px; }
    .cta { all: unset; cursor: pointer; background: #f2f4f7; color: #111418; font-weight: 600; padding: 7px 12px; border-radius: 9px; font-size: 13px; }
    .cta.ghost { background: transparent; color: #c7ccd6; border: 1px solid #343b46; }
    .gate { position: fixed; inset: 0; background: rgba(10,12,15,.55); display: grid; place-items: center; }
    .card { background: #111418; color: #f2f4f7; width: min(460px, 92vw); border-radius: 16px; padding: 18px; box-shadow: 0 20px 60px rgba(0,0,0,.4); font-size: 14px; }
    .card p { color: #c7ccd6; margin: 6px 0 10px; }
    .verdict { font-weight: 700; font-size: 16px; margin-bottom: 4px; }
    .verdict.high { color: #ff7b7f; } .verdict.medium { color: #ffc457; } .verdict.low { color: #5fe39a; }
    .summary { font-size: 13px; }
    .toast { position: fixed; right: 16px; bottom: 80px; background: #111418; color: #f2f4f7; padding: 10px 14px; border-radius: 10px; font-size: 13px; box-shadow: 0 8px 30px rgba(0,0,0,.25); }
  `;
})();
