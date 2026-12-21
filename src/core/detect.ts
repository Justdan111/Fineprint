// Page detection (spec §4.1) as pure functions over a Document, so it runs in the
// content script and in happy-dom unit tests alike. Visibility is injected because
// happy-dom has no layout.
import { extractFromDocument } from "./extract";
import {
  AGREE_CONTEXT,
  AGREE_ON_BUTTON,
  classifyLink,
  CLICKWRAP_PHRASE,
  LEGAL_PATH_OR_TITLE,
  legaleseScore,
  looksLikeCookieBanner,
  SUBMIT_LIKE,
} from "./patterns";
import type { LegalDoc, LegalLink, PageScan } from "./types";

export type AgreeKind = "checkbox" | "button" | "clickwrap";

export interface AgreeControl {
  el: Element;
  kind: AgreeKind;
  label: string;
}

export type VisibilityCheck = (el: Element) => boolean;

export const MAX_LINKS = 6;
export const LEGAL_PAGE_MIN_CHARS = 2500;
export const LEGAL_PAGE_MIN_DENSITY = 4;

export function textOf(el: Element | null | undefined, max = 300): string {
  return (el?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Label text for a checkbox: label[for], wrapping label, aria-label, aria-labelledby, then nearby text. */
export function labelFor(input: Element): string {
  const doc = input.ownerDocument;
  const bits: string[] = [];
  const id = input.getAttribute("id");
  if (id) {
    // Compare htmlFor directly rather than building a selector, so odd ids need no escaping.
    for (const l of Array.from(doc.getElementsByTagName("label"))) {
      if (l.htmlFor === id) bits.push(textOf(l));
    }
  }
  const wrap = input.closest("label");
  if (wrap) bits.push(textOf(wrap));
  const aria = input.getAttribute("aria-label");
  if (aria) bits.push(aria);
  const by = input.getAttribute("aria-labelledby");
  if (by) for (const ref of by.split(/\s+/)) bits.push(textOf(doc.getElementById(ref)));
  // The checkbox + sibling <span> pattern has no label at all.
  if (!bits.join("").trim()) {
    bits.push(textOf(input.parentElement), textOf(input.parentElement?.parentElement));
  }
  return bits.join(" ").replace(/\s+/g, " ").trim().slice(0, 400);
}

function agreeContainer(el: Element): Element | null {
  return el.closest("form, [role='dialog'], dialog") ?? el.parentElement;
}

export function findAgreeControls(doc: Document, isVisible: VisibilityCheck): AgreeControl[] {
  const found: AgreeControl[] = [];

  for (const cb of Array.from(doc.querySelectorAll("input[type='checkbox'], [role='checkbox']"))) {
    const label = labelFor(cb);
    if (AGREE_CONTEXT.test(label) && !looksLikeCookieBanner(label)) {
      found.push({ el: cb, kind: "checkbox", label });
    }
  }

  const buttons = doc.querySelectorAll(
    "button, input[type='submit'], input[type='button'], [role='button'], a.button, a.btn",
  );
  for (const btn of Array.from(buttons)) {
    const t = ((btn as HTMLInputElement).value || textOf(btn, 80)).trim();
    if (!t || t.length > 60) continue;
    const verbOnButton = AGREE_ON_BUTTON.test(t);
    const submitLike = SUBMIT_LIKE.test(t);
    // Cheap test first: reading container text is the expensive part of a scan.
    if (!verbOnButton && !submitLike) continue;
    const container =
      btn.closest("form, [role='dialog'], dialog, section, div") ?? btn.parentElement;
    const ctx = textOf(container, 1500);
    if (looksLikeCookieBanner(ctx)) continue;
    if (submitLike && CLICKWRAP_PHRASE.test(ctx) && AGREE_CONTEXT.test(ctx)) {
      found.push({ el: btn, kind: "clickwrap", label: t });
    } else if (verbOnButton && AGREE_CONTEXT.test(ctx)) {
      found.push({ el: btn, kind: "button", label: t });
    }
  }

  return found.filter((f) => isVisible(f.el));
}

export function findLegalLinks(doc: Document, agree: AgreeControl[], pageUrl: string): LegalLink[] {
  const page = new URL(pageUrl);
  const containers = agree.map((a) => agreeContainer(a.el)).filter((c): c is Element => !!c);
  const seen = new Map<string, LegalLink>();
  for (const a of Array.from(doc.querySelectorAll("a[href]"))) {
    let url: URL;
    try {
      url = new URL(a.getAttribute("href") ?? "", page);
    } catch {
      continue;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    url.hash = "";
    const text = textOf(a, 120);
    const cls = classifyLink(text, url.pathname + url.search);
    if (!cls) continue;
    const nearAgree = containers.some((c) => c.contains(a));
    const weight = cls.weight + (nearAgree ? 10 : 0) + (url.origin === page.origin ? 1 : 0);
    const prev = seen.get(url.href);
    if (!prev || prev.weight < weight) {
      seen.set(url.href, {
        url: url.href,
        text: text.slice(0, 80),
        type: cls.type,
        weight,
        nearAgree,
      });
    }
  }
  return [...seen.values()].sort((a, b) => b.weight - a.weight).slice(0, MAX_LINKS);
}

/** Is this page itself a legal document? Path or title, length and legalese density must all agree. */
export function detectLegalPage(doc: Document, pageUrl: string, now: number): LegalDoc | null {
  const url = new URL(pageUrl);
  if (!LEGAL_PATH_OR_TITLE.test(`${url.pathname} ${doc.title}`)) return null;
  const { title, text } = extractFromDocument(doc);
  if (text.length < LEGAL_PAGE_MIN_CHARS) return null;
  if (legaleseScore(text) < LEGAL_PAGE_MIN_DENSITY) return null;
  url.hash = "";
  return {
    url: url.href,
    title: title || doc.title,
    text,
    type: "current-page",
    fetchedAt: now,
    hash: "",
  };
}

/** Only rescans whose signature changed are reported to the background (§4.1). */
export function scanSignature(
  links: LegalLink[],
  agreeCount: number,
  isLegalPage: boolean,
): string {
  return JSON.stringify([links.map((l) => l.url), agreeCount, isLegalPage]);
}

export interface ScanOutput {
  scan: PageScan;
  agree: AgreeControl[];
  signature: string;
}

export function scanPage(
  doc: Document,
  pageUrl: string,
  isVisible: VisibilityCheck,
  now: number,
): ScanOutput {
  const agree = findAgreeControls(doc, isVisible);
  const links = findLegalLinks(doc, agree, pageUrl);
  const currentPageDoc = detectLegalPage(doc, pageUrl, now);
  const clean = new URL(pageUrl);
  clean.hash = "";
  return {
    agree,
    signature: scanSignature(links, agree.length, !!currentPageDoc),
    scan: {
      pageUrl: clean.href,
      pageTitle: doc.title,
      links,
      agreeCount: agree.length,
      checkboxCount: agree.filter((a) => a.kind === "checkbox").length,
      clickwrapCount: agree.filter((a) => a.kind === "clickwrap").length,
      currentPageDoc,
      manualUrls: [],
      at: now,
    },
  };
}
