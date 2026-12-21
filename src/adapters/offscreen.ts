// The service worker has no DOMParser (spec §7.1), so parsing happens in an offscreen document.
import type { Extracted } from "../core/extract";
import { PARSE_HTML, PARSE_PDF } from "../core/messages";
import { send } from "./messaging";

const OFFSCREEN_PATH = "offscreen.html";
let creating: Promise<void> | null = null;

async function ensureOffscreen(): Promise<void> {
  if (await chrome.offscreen.hasDocument()) return;
  // Two parses starting together must not both try to create it.
  creating ??= chrome.offscreen
    .createDocument({
      url: OFFSCREEN_PATH,
      reasons: [chrome.offscreen.Reason.DOM_PARSER],
      justification: "Parse fetched terms-of-service HTML and PDF files into readable text.",
    })
    .catch((e: unknown) => {
      if (!String(e).includes("single offscreen")) throw e;
    })
    .finally(() => {
      creating = null;
    });
  await creating;
}

export async function parseHtml(html: string, url: string): Promise<Extracted> {
  await ensureOffscreen();
  return send(PARSE_HTML, { html, url });
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  // Chunked: String.fromCharCode(...bigArray) overflows the call stack.
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function parsePdf(bytes: ArrayBuffer, url: string): Promise<Extracted> {
  await ensureOffscreen();
  return send(PARSE_PDF, { base64: toBase64(bytes), url });
}
