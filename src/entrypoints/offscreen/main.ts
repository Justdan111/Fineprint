// Offscreen document: the service worker has no DOMParser, so HTML and PDF parsing happens here.
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { listen } from "../../adapters/messaging";
import { extractFromHtml } from "../../core/extract";
import { handle, PARSE_HTML, PARSE_PDF } from "../../core/messages";
import { extractPdf } from "../../core/pdf";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const parser = new DOMParser();

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

listen("offscreen", [
  handle(PARSE_HTML, ({ html, url }) => extractFromHtml(html, url, parser)),
  handle(PARSE_PDF, async ({ base64 }) => {
    try {
      return await extractPdf(pdfjs, fromBase64(base64));
    } catch (e) {
      throw new Error(
        `the PDF couldn't be read (${e instanceof Error ? e.message : "unknown error"})`,
        { cause: e },
      );
    }
  }),
]);
