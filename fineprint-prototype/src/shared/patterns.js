// Shared patterns for spotting legal documents and "I agree" controls.
// Loaded as a classic script (content script + extension pages), so it
// attaches to globalThis instead of using ES module exports.
(function (root) {
  // Text or URL that suggests a link points at a legal document.
  // Each entry: [regex, docType, weight]. Higher weight = more likely to matter.
  const LINK_PATTERNS = [
    [/terms\s*(of|&|and)?\s*(service|use|conditions|sale)|\bt\s*&\s*c'?s?\b|\btos\b/i, "terms", 10],
    [/user\s+agreement|subscriber\s+agreement|customer\s+agreement|service\s+agreement/i, "terms", 9],
    [/\beula\b|end[-\s]user\s+licen[cs]e/i, "eula", 9],
    [/privacy\s*(policy|notice|statement)?|data\s+(policy|protection)/i, "privacy", 8],
    [/subscription\s+terms|billing\s+terms|refund\s+policy|cancellation\s+policy/i, "billing", 8],
    [/acceptable\s+use|community\s+guidelines|content\s+policy/i, "usage", 5],
    [/cookie\s+(policy|notice)/i, "cookies", 3],
    [/\blegal\b/i, "legal", 3],
  ];

  const HREF_PATTERNS = [
    [/\/(terms|tos|terms-of-service|terms-of-use|terms-and-conditions|conditions|user-agreement)(\/|\.|$|\?|#|-)/i, "terms", 8],
    [/\/(eula|license-agreement)(\/|\.|$|\?|#)/i, "eula", 8],
    [/\/(privacy|privacy-policy|privacy-notice|data-policy)(\/|\.|$|\?|#|-)/i, "privacy", 7],
    [/\/(refund|billing|subscription)[-_]?(policy|terms)?(\/|\.|$|\?|#)/i, "billing", 6],
    [/\/legal(\/|\.|$|\?|#)/i, "legal", 4],
    [/\/cookie[-_]?(policy|notice)?(\/|\.|$|\?|#)/i, "cookies", 2],
  ];

  // Words near a checkbox/button that mean "you are agreeing to legal terms".
  const AGREE_CONTEXT = /\b(terms|conditions|privacy|policy|agreement|eula|licen[cs]e|consent)\b/i;
  const AGREE_VERB = /\b(i\s+agree|agree|accept|consent|i\s+have\s+read|i\s+acknowledge|by\s+(clicking|signing|continuing|creating|registering|tapping))\b/i;
  // Things that look like agree controls but are just cookie banners.
  const COOKIE_ONLY = /\bcookies?\b/i;

  // Markers that a page *is* a legal document.
  const LEGALESE = [
    /\bshall\b/gi, /\bherein(after)?\b/gi, /\bliabilit(y|ies)\b/gi, /\bgoverning\s+law\b/gi,
    /\bindemnif(y|ication)\b/gi, /\bwarrant(y|ies)\b/gi, /\barbitration\b/gi, /\bterminat(e|ion)\b/gi,
    /\bthird[-\s]part(y|ies)\b/gi, /\bpersonal\s+(data|information)\b/gi, /\bthese\s+terms\b/gi,
  ];

  function classifyLink(text, href) {
    let best = null;
    const t = (text || "").trim().slice(0, 120);
    for (const [re, type, w] of LINK_PATTERNS) {
      if (re.test(t) && (!best || w > best.weight)) best = { type, weight: w };
    }
    for (const [re, type, w] of HREF_PATTERNS) {
      if (re.test(href || "") && (!best || w > best.weight)) best = { type, weight: w };
    }
    return best;
  }

  function legaleseScore(text) {
    if (!text) return 0;
    let hits = 0;
    for (const re of LEGALESE) {
      const m = text.match(re);
      if (m) hits += Math.min(m.length, 15);
    }
    // normalise per 1,000 words
    const words = text.split(/\s+/).length || 1;
    return (hits / words) * 1000;
  }

  root.FinePatterns = {
    LINK_PATTERNS, HREF_PATTERNS, AGREE_CONTEXT, AGREE_VERB, COOKIE_ONLY,
    classifyLink, legaleseScore,
  };
})(globalThis);
