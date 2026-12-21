import type { DocType, PageScan } from "./types";
import { isPrivateHost, hostOf, sameSite } from "./util/url";

export interface DocTarget {
  url: string;
  type: DocType;
  /** Pasted by the user: trusted for the helper-tab fallback and private hosts. */
  manual: boolean;
  /** Same site as the page, so rendering it in a helper tab only reuses cookies the user already has there. */
  sameSite: boolean;
  /** The page that pointed at this doc: redirects are re-checked against it. */
  pageUrl: string;
}

const PRIORITY: Record<DocType, number> = {
  terms: 0,
  eula: 0,
  "current-page": 0,
  billing: 1,
  privacy: 1,
  usage: 3,
  legal: 4,
  cookies: 5,
};

/**
 * Chooses which linked documents to read (spec §4.1, §7.12):
 * near-agree links first, then core documents, then by weight. Cookie and generic
 * "legal" pages are only read when fewer than 2 core documents were found.
 */
export function pickDocs(
  scan: Pick<PageScan, "links" | "manualUrls" | "pageUrl" | "currentPageDoc">,
  max: number,
): DocTarget[] {
  const pagePrivate = isPrivateHost(hostOf(scan.pageUrl));
  const links = [...scan.links]
    // A public page pointing us at a private host is an SSRF attempt, not a terms link.
    .filter((l) => pagePrivate || !isPrivateHost(hostOf(l.url)))
    .sort(
      (a, b) =>
        Number(b.nearAgree) - Number(a.nearAgree) ||
        PRIORITY[a.type] - PRIORITY[b.type] ||
        b.weight - a.weight,
    );
  const core = links.filter((l) => (l.type !== "cookies" && l.type !== "legal") || l.nearAgree);
  const chosen = core.length >= 2 ? core : links;

  const current = scan.currentPageDoc?.url;
  const seen = new Set<string>(current ? [current] : []);
  const out: DocTarget[] = [];
  for (const url of scan.manualUrls) {
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({
      url,
      type: "terms",
      manual: true,
      sameSite: sameSite(url, scan.pageUrl),
      pageUrl: scan.pageUrl,
    });
  }
  for (const l of chosen) {
    if (seen.has(l.url)) continue;
    seen.add(l.url);
    out.push({
      url: l.url,
      type: l.type,
      manual: false,
      sameSite: sameSite(l.url, scan.pageUrl),
      pageUrl: scan.pageUrl,
    });
  }
  return out.slice(0, max);
}

const LABELS: Record<DocType, string> = {
  terms: "Terms",
  eula: "Licence Agreement",
  privacy: "Privacy Policy",
  billing: "Billing Terms",
  usage: "Acceptable Use Policy",
  cookies: "Cookie Policy",
  legal: "Legal page",
  "current-page": "this page",
};

export function docLabel(type: DocType): string {
  return LABELS[type];
}
