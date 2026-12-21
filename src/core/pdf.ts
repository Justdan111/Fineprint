// PDF → text with pdf.js (spec §4.2, new in v1). The library is passed in so the
// offscreen document and Node unit tests can each load their own build.
import { cleanText, MAX_DOC_CHARS, type Extracted } from "./extract";

interface TextItemLike {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
}

export interface PdfLib {
  getDocument(src: { data: Uint8Array; isEvalSupported?: boolean; disableFontFace?: boolean }): {
    promise: Promise<{
      numPages: number;
      getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }>;
      getMetadata(): Promise<{ info?: unknown }>;
    }>;
    destroy(): Promise<void>;
  };
}

/** Joins text items into lines (by y position), and lines into paragraphs where the gap is large. */
export function itemsToText(items: TextItemLike[]): string {
  const out: string[] = [];
  let lastY: number | undefined;
  for (const it of items) {
    if (typeof it.str !== "string") continue;
    const y = it.transform?.[5];
    if (lastY !== undefined && y !== undefined && Math.abs(y - lastY) > 1) {
      // A gap of more than ~1.5 lines is a paragraph break.
      out.push(Math.abs(y - lastY) > 20 ? "\n\n" : "\n");
    }
    out.push(it.str);
    if (it.hasEOL) out.push("\n");
    if (y !== undefined) lastY = y;
  }
  return out.join("");
}

export async function extractPdf(
  lib: PdfLib,
  data: Uint8Array,
  maxPages = 200,
): Promise<Extracted> {
  // eval off: PDFs are untrusted input.
  const task = lib.getDocument({ data, isEvalSupported: false, disableFontFace: true });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    let total = 0;
    for (let n = 1; n <= Math.min(pdf.numPages, maxPages) && total < MAX_DOC_CHARS; n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      const text = itemsToText(content.items as TextItemLike[]);
      pages.push(text);
      total += text.length;
    }
    const meta = await pdf.getMetadata().catch(() => ({ info: undefined }));
    const info = meta.info as { Title?: unknown } | undefined;
    const title = typeof info?.Title === "string" ? info.Title.trim() : "";
    // Single newlines inside a paragraph are just PDF line wraps.
    const text = cleanText(pages.join("\n\n").replace(/([^\n])\n(?!\n)/g, "$1 "));
    return {
      title: title || (text.split("\n")[0] ?? "").slice(0, 120),
      text: text.slice(0, MAX_DOC_CHARS),
    };
  } finally {
    await task.destroy();
  }
}
