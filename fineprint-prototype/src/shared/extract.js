// Turns an HTML Document into clean, paragraph-separated text.
// Works on live pages (content script) and on parsed HTML strings
// (offscreen document), where innerText isn't available because nothing
// is laid out — so we walk the DOM ourselves and insert line breaks.
(function (root) {
  const DROP = "script,style,noscript,svg,canvas,iframe,template,nav,header,footer,aside,form,button,select,dialog,[aria-hidden='true'],[hidden]";
  const BLOCK = new Set([
    "P", "DIV", "SECTION", "ARTICLE", "MAIN", "LI", "UL", "OL", "TABLE", "TR", "TD", "TH",
    "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE", "DD", "DT", "DL", "BR", "HR",
  ]);

  function pickRoot(doc) {
    const candidates = [
      "main article", "article", "main", "[role='main']", "#content", ".content",
      "#main", ".main", ".legal", ".terms", ".policy", "body",
    ];
    let best = null;
    let bestLen = 0;
    for (const sel of candidates) {
      for (const el of doc.querySelectorAll(sel)) {
        const len = (el.textContent || "").length;
        // Prefer the most specific container that still holds most of the text.
        if (len > bestLen * 1.25 || (!best && len > 0)) { best = el; bestLen = len; }
      }
      if (best && sel !== "body" && bestLen > 3000) break;
    }
    return best || doc.body || doc.documentElement;
  }

  function walk(node, out) {
    if (node.nodeType === 3) { out.push(node.nodeValue); return; }
    if (node.nodeType !== 1) return;
    const tag = node.tagName;
    const isBlock = BLOCK.has(tag);
    if (isBlock) out.push("\n");
    if (/^H[1-6]$/.test(tag)) out.push("\n## ");
    if (tag === "LI") out.push("• ");
    for (const child of node.childNodes) walk(child, out);
    if (isBlock) out.push("\n");
  }

  function clean(text) {
    return text
      .replace(/[ \t\u00a0]+/g, " ")
      .replace(/ *\n */g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function extractFromDocument(doc) {
    const rootEl = pickRoot(doc);
    // Work on a clone so we never mutate the live page.
    const clone = rootEl.cloneNode(true);
    clone.querySelectorAll(DROP).forEach((el) => el.remove());
    const parts = [];
    walk(clone, parts);
    const text = clean(parts.join(""));
    const title = (doc.querySelector("h1")?.textContent || doc.title || "").trim().slice(0, 200);
    return { title, text };
  }

  function extractFromHtml(html, baseUrl) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    if (baseUrl) {
      const base = doc.createElement("base");
      base.href = baseUrl;
      doc.head?.prepend(base);
    }
    return extractFromDocument(doc);
  }

  root.FineExtract = { extractFromDocument, extractFromHtml, clean };
})(globalThis);
