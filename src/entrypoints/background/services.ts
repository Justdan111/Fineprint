// Wires core modules to their chrome-backed implementations.
import { localKV } from "../../adapters/chromeStorage";
import { renderInTab } from "../../adapters/helperTab";
import { parseHtml, parsePdf } from "../../adapters/offscreen";
import { idbDocCache } from "../../core/db";
import { getDocument, type FetchDeps } from "../../core/fetchDoc";
import { createStore } from "../../core/storage";

export const store = createStore(localKV);

export const fetchDeps: FetchDeps = {
  fetch: (url, init) => fetch(url, init),
  parseHtml,
  parsePdf,
  renderInTab,
  cache: idbDocCache,
  now: () => Date.now(),
};

export { getDocument };
