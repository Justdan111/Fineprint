// "Show it in the document" links use Chrome's text fragments: #:~:text=start,end

const enc = (s: string) => encodeURIComponent(s).replace(/-/g, "%2D").replace(/,/g, "%2C");

/**
 * Builds a fragment from the first and last few words of a quote. A range is more
 * robust than the whole quote: one changed character in the middle still matches.
 */
export function textFragmentUrl(docUrl: string, quote: string): string {
  const words = quote
    .replace(/\s+/g, " ")
    .replace(/^[•"“'\s]+|["”'\s]+$/g, "")
    .split(" ")
    .filter(Boolean);
  const base = docUrl.split("#")[0] ?? docUrl;
  if (words.length === 0) return base;
  if (words.length <= 8) return `${base}#:~:text=${enc(words.join(" "))}`;
  return `${base}#:~:text=${enc(words.slice(0, 4).join(" "))},${enc(words.slice(-4).join(" "))}`;
}
