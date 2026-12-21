// The change check (spec §4.7 A): re-fetch, ignore cosmetic edits, diff, flag delta,
// optional AI verdict on the changed paragraphs only. Pure; everything else is injected.
import { errorMessage } from "../messages";
import { docLabel } from "../pickDocs";
import type { DiffReviewResponse, LegalDoc, TermsChange, WatchedDoc, WatchedSite } from "../types";
import { gunzip } from "../util/compress";
import { sha256, textHash } from "../util/hash";
import { isCosmeticChange } from "./cosmetic";
import { deltaSummary, diffDocs, directionOf, flagDelta } from "./diff";
import { addVersion, replaceCurrent, versionOf } from "./watchlist";

/** At most this many documents per run (spec), so a long watchlist doesn't hammer the network. */
export const MAX_DOCS_PER_RUN = 10;

export interface CheckDeps {
  fetchDoc: (doc: WatchedDoc, site: WatchedSite) => Promise<LegalDoc>;
  /** Present when AI is on and configured. */
  review?: (pairs: { before: string; after: string }[]) => Promise<DiffReviewResponse>;
  now: () => number;
  /** Jittered pause between fetches. */
  pause: () => Promise<void>;
}

export interface CheckResult {
  sites: WatchedSite[];
  changes: TermsChange[];
  checked: number;
  errors: string[];
}

/** Checks the sites that waited longest first, up to MAX_DOCS_PER_RUN documents. */
export async function checkSites(sites: WatchedSite[], deps: CheckDeps): Promise<CheckResult> {
  const order = [...sites].sort((a, b) => (a.lastCheckedAt ?? 0) - (b.lastCheckedAt ?? 0));
  const out: CheckResult = { sites: [], changes: [], checked: 0, errors: [] };
  for (const original of order) {
    if (out.checked >= MAX_DOCS_PER_RUN) {
      out.sites.push(original);
      continue;
    }
    const site: WatchedSite = { ...original, docs: [...original.docs] };
    let allChecked = true;
    for (let i = 0; i < site.docs.length; i++) {
      const doc = site.docs[i];
      const current = doc?.versions[0];
      if (!doc || !current) continue;
      if (out.checked >= MAX_DOCS_PER_RUN) {
        allChecked = false;
        break;
      }
      if (out.checked > 0) await deps.pause();
      out.checked++;
      try {
        const fresh = await deps.fetchDoc(doc, site);
        if ((await textHash(fresh.text)) === current.hash) continue;
        const now = deps.now();
        const version = await versionOf(fresh, now);
        const oldText = await gunzip(current.textGz);
        const delta = flagDelta(current.flags, version.flags);
        const flagsMoved =
          delta.added.length + delta.removed.length + delta.severityChanges.length > 0;
        // Belt and braces: if the rules see a different set of clauses, it isn't cosmetic,
        // whatever the text filter thinks.
        if (!flagsMoved && isCosmeticChange(oldText, fresh.text)) {
          site.docs[i] = replaceCurrent(doc, version);
          continue;
        }
        const diff = diffDocs(oldText, fresh.text);
        const change: TermsChange = {
          id: `chg-${(await sha256(`${doc.url}|${version.hash}`)).slice(0, 16)}`,
          origin: site.origin,
          docUrl: doc.url,
          detectedAt: now,
          direction: directionOf(delta),
          summary: deltaSummary(delta),
          addedFlags: delta.added,
          removedFlags: delta.removed,
          severityChanges: delta.severityChanges,
          diff: diff.parts,
          read: false,
        };
        if (deps.review && diff.pairs.length) {
          try {
            const r = await deps.review(diff.pairs);
            // Like the main review, the AI can make the verdict worse but not hide new rule flags.
            change.direction = change.direction === "worse" ? "worse" : r.direction;
            change.summary = r.summary;
            change.notableChanges = r.notableChanges;
          } catch (e) {
            out.errors.push(
              `AI review of the ${docLabel(doc.type)} change failed: ${errorMessage(e)}`,
            );
          }
        }
        site.docs[i] = addVersion(doc, version);
        site.unreadChanges += 1;
        out.changes.push(change);
      } catch (e) {
        out.errors.push(
          `${site.title}: couldn't re-read the ${docLabel(doc.type)} (${errorMessage(e)})`,
        );
      }
    }
    if (allChecked) site.lastCheckedAt = deps.now();
    out.sites.push(site);
  }
  return out;
}
