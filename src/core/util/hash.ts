/** Lowercase, alphanumerics only: the normal form for quote checks and change hashes. */
export function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Hash of the normalised text, so whitespace and punctuation churn alone never counts as a change. */
export function textHash(text: string): Promise<string> {
  return sha256(normalizeForMatch(text));
}
