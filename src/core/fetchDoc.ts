// fetch → offscreen parse → helper-tab fallback → PDF (spec §4.2).
// Every platform capability is injected, so this runs in unit tests with fakes.
import { MAX_DOC_CHARS, type Extracted } from "./extract";
import type { DocTarget } from "./pickDocs";
import type { LegalDoc } from "./types";
import { textHash } from "./util/hash";
import { DAY_MS } from "./util/time";

export const DOC_TTL = 7 * DAY_MS;
/** Under this, the HTML was probably an empty shell rendered by JavaScript. */
export const JS_RENDER_THRESHOLD = 1500;
export const MIN_DOC_CHARS = 400;

export interface DocCache {
  get(url: string): Promise<LegalDoc | undefined>;
  put(doc: LegalDoc): Promise<void>;
}

export interface FetchDeps {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  parseHtml: (html: string, url: string) => Promise<Extracted>;
  parsePdf: (bytes: ArrayBuffer, url: string) => Promise<Extracted>;
  /** Opens the URL in an inactive tab, waits for load + 1.5 s, extracts, closes the tab. */
  renderInTab: (url: string) => Promise<Extracted>;
  cache: DocCache;
  now: () => number;
}

export async function getDocument(
  target: Pick<DocTarget, "url" | "type" | "manual" | "sameSite">,
  deps: FetchDeps,
  opts: { force?: boolean } = {},
): Promise<LegalDoc> {
  if (!opts.force) {
    const cached = await deps.cache.get(target.url);
    if (cached && deps.now() - cached.fetchedAt < DOC_TTL) return cached;
  }

  let res: Response;
  try {
    // No cookies go to terms pages (spec §8).
    res = await deps.fetch(target.url, {
      credentials: "omit",
      redirect: "follow",
      cache: "no-store",
    });
  } catch {
    throw new Error("the site couldn't be reached (offline, or it blocked the request)");
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const finalUrl = res.url || target.url;
  const contentType = res.headers.get("content-type") ?? "";
  let doc: Extracted;
  if (contentType.includes("application/pdf") || /\.pdf($|\?)/i.test(new URL(finalUrl).pathname)) {
    doc = await deps.parsePdf(await res.arrayBuffer(), finalUrl);
  } else if (contentType && !/html|text\/plain|xml/.test(contentType)) {
    throw new Error(`unsupported document type (${contentType.split(";")[0] ?? contentType})`);
  } else {
    const body = await res.text();
    doc = contentType.includes("text/plain")
      ? { title: "", text: body }
      : await deps.parseHtml(body, finalUrl);
    if (doc.text.length < JS_RENDER_THRESHOLD) {
      // Helper tabs carry the user's cookies, so only for same-site or pasted links (PLAN decision 21).
      if (target.manual || target.sameSite) {
        try {
          const rendered = await deps.renderInTab(finalUrl);
          if (rendered.text.length > doc.text.length) doc = rendered;
        } catch (e) {
          console.warn("[fineprint] helper tab failed", finalUrl, e);
        }
      } else if (doc.text.length < MIN_DOC_CHARS) {
        throw new Error(
          "this page is built with JavaScript; open it, or paste its link into the Fineprint panel",
        );
      }
    }
  }

  const text = doc.text.slice(0, MAX_DOC_CHARS);
  if (text.length < MIN_DOC_CHARS) throw new Error("too little text found");
  const out: LegalDoc = {
    url: finalUrl,
    title: doc.title || new URL(finalUrl).pathname,
    text,
    type: target.type,
    fetchedAt: deps.now(),
    hash: await textHash(text),
  };
  await deps.cache.put(out).catch((e: unknown) => {
    console.warn("[fineprint] couldn't cache document", e);
  });
  return out;
}
