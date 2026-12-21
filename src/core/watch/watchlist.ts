// Watched sites (spec §4.7 A): each document keeps its newest 3 versions, gzipped.
import { runRulesOnDocs } from "../rules";
import type {
  Flag,
  LegalDoc,
  WatchedDoc,
  WatchedDocVersion,
  WatchedSite,
  WatchedSiteSummary,
} from "../types";
import { gzip } from "../util/compress";
import { textHash } from "../util/hash";

export const MAX_VERSIONS = 3;

export function rulesFor(doc: LegalDoc): Flag[] {
  return runRulesOnDocs([doc]);
}

export async function versionOf(doc: LegalDoc, now: number): Promise<WatchedDocVersion> {
  return {
    hash: await textHash(doc.text),
    fetchedAt: now,
    textGz: await gzip(doc.text),
    flags: rulesFor(doc),
  };
}

/** Creates or refreshes a watched site; documents already watched keep their history. */
export async function watchDocs(
  existing: WatchedSite | undefined,
  init: { origin: string; title: string; acceptedAt?: number; pageUrl: string },
  docs: LegalDoc[],
  now: number,
): Promise<WatchedSite> {
  const site: WatchedSite = existing
    ? { ...existing, docs: [...existing.docs] }
    : { origin: init.origin, title: init.title, watchedSince: now, docs: [], unreadChanges: 0 };
  if (init.acceptedAt !== undefined) site.acceptedAt = init.acceptedAt;
  for (const d of docs) {
    if (site.docs.some((w) => w.url === d.url)) continue;
    site.docs.push({
      url: d.url,
      type: d.type,
      pageUrl: init.pageUrl,
      versions: [await versionOf(d, now)],
    });
  }
  return site;
}

export function addVersion(doc: WatchedDoc, v: WatchedDocVersion): WatchedDoc {
  return { ...doc, versions: [v, ...doc.versions].slice(0, MAX_VERSIONS) };
}

/** Same text, new hash (a cosmetic edit): replace the current version in place. */
export function replaceCurrent(doc: WatchedDoc, v: WatchedDocVersion): WatchedDoc {
  return { ...doc, versions: [v, ...doc.versions.slice(1)] };
}

export function summarize(s: WatchedSite): WatchedSiteSummary {
  const out: WatchedSiteSummary = {
    origin: s.origin,
    title: s.title,
    watchedSince: s.watchedSince,
    unreadChanges: s.unreadChanges,
    docs: s.docs.map((d) => ({
      url: d.url,
      type: d.type,
      versions: d.versions.length,
      lastFetchedAt: d.versions[0]?.fetchedAt ?? 0,
    })),
  };
  if (s.acceptedAt !== undefined) out.acceptedAt = s.acceptedAt;
  if (s.lastCheckedAt !== undefined) out.lastCheckedAt = s.lastCheckedAt;
  return out;
}
