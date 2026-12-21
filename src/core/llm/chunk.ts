/** About 18k characters per chunk (spec §4.4): big enough for context, small enough for free models. */
export const CHUNK_CHARS = 18_000;

/**
 * Splits text at paragraph boundaries into chunks of at most `max` characters.
 * A single paragraph longer than `max` is split at sentence ends, then hard-cut.
 */
export function chunkText(text: string, max = CHUNK_CHARS): string[] {
  const pieces: string[] = [];
  for (const para of text.split(/\n\s*\n/)) {
    const p = para.trim();
    if (!p) continue;
    if (p.length <= max) {
      pieces.push(p);
      continue;
    }
    let buf = "";
    for (const sentence of p.split(/(?<=[.!?;])\s+/)) {
      for (let s = sentence; s; s = s.slice(max)) {
        const part = s.slice(0, max);
        if (buf && buf.length + 1 + part.length > max) {
          pieces.push(buf);
          buf = "";
        }
        buf = buf ? `${buf} ${part}` : part;
      }
    }
    if (buf) pieces.push(buf);
  }
  const chunks: string[] = [];
  let cur = "";
  for (const p of pieces) {
    if (cur && cur.length + 2 + p.length > max) {
      chunks.push(cur);
      cur = "";
    }
    cur = cur ? `${cur}\n\n${p}` : p;
  }
  if (cur) chunks.push(cur);
  return chunks;
}
