// DOM → clean, paragraph-separated text (spec §4.2).
// Runs on live pages (content script, helper tab) and on parsed documents (offscreen),
// where innerText returns nothing useful because nothing is laid out. So we walk the
// DOM ourselves and insert line breaks at block elements.

export const MAX_DOC_CHARS = 150_000;

const DROP =
  "script,style,noscript,svg,canvas,iframe,template,nav,header,footer,aside,form,button,select,dialog,[hidden],[aria-hidden='true']";

const BLOCK = new Set([
  "P",
  "DIV",
  "SECTION",
  "ARTICLE",
  "MAIN",
  "LI",
  "UL",
  "OL",
  "TABLE",
  "TR",
  "TD",
  "TH",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "BLOCKQUOTE",
  "PRE",
  "DD",
  "DT",
  "DL",
  "BR",
  "HR",
]);

const ROOT_CANDIDATES = [
  "main article",
  "article",
  "main",
  "[role='main']",
  "#content",
  ".content",
  "#main",
  ".main",
  ".legal",
  ".terms",
  ".policy",
];

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

/** Picks the most specific container that still holds most of the page's text. */
export function pickRoot(doc: Document): Element {
  const body = doc.body as HTMLElement | null;
  const bodyLen = body?.textContent.length ?? 0;
  for (const sel of ROOT_CANDIDATES) {
    let best: Element | null = null;
    let bestLen = 0;
    for (const el of Array.from(doc.querySelectorAll(sel))) {
      const len = el.textContent.length;
      if (len > bestLen) {
        best = el;
        bestLen = len;
      }
    }
    // A <main> holding a sliver of the page (a cookie notice, a hero) isn't the document.
    if (best && bestLen > 400 && bestLen >= bodyLen * 0.4) return best;
  }
  return body ?? doc.documentElement;
}

function walk(node: Node, out: string[], pre = false): void {
  if (node.nodeType === TEXT_NODE) {
    // Source newlines inside a <p> aren't line breaks (HTML whitespace collapsing),
    // otherwise one paragraph would come out as several.
    const v = node.nodeValue ?? "";
    out.push(pre ? v : v.replace(/\s+/g, " "));
    return;
  }
  if (node.nodeType !== ELEMENT_NODE) return;
  const tag = (node as Element).tagName.toUpperCase();
  const isBlock = BLOCK.has(tag);
  if (isBlock) out.push("\n");
  if (/^H[1-6]$/.test(tag)) out.push("\n");
  if (tag === "LI") out.push("• ");
  for (const child of Array.from(node.childNodes)) walk(child, out, pre || tag === "PRE");
  if (isBlock) out.push("\n");
  if (tag === "P" || /^H[1-6]$/.test(tag)) out.push("\n");
}

export function cleanText(text: string): string {
  return text
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface Extracted {
  title: string;
  text: string;
}

export function extractFromDocument(doc: Document): Extracted {
  const root = pickRoot(doc);
  // Clone so the live page is never mutated.
  const clone = root.cloneNode(true) as Element;
  for (const el of Array.from(clone.querySelectorAll(DROP))) el.remove();
  const parts: string[] = [];
  walk(clone, parts);
  const text = cleanText(parts.join("")).slice(0, MAX_DOC_CHARS);
  const h1 = doc.querySelector("h1")?.textContent ?? "";
  const title = (h1.trim() || doc.title).replace(/\s+/g, " ").trim().slice(0, 200);
  return { title, text };
}

/** For HTML fetched by the background: parse (with the base URL set, so relative links resolve) and extract. */
export function extractFromHtml(html: string, baseUrl: string, parser: DOMParser): Extracted {
  const doc = parser.parseFromString(html, "text/html");
  const base = doc.createElement("base");
  base.href = baseUrl;
  doc.head.prepend(base);
  return extractFromDocument(doc);
}

/** Splits extracted text into paragraphs: the unit for chunking and diffs. */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n{2,}|\n(?=• )/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}
