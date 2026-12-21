chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== "offscreen" || msg.type !== "PARSE_HTML") return;
  try {
    sendResponse({ ok: true, ...globalThis.FineExtract.extractFromHtml(msg.html, msg.url) });
  } catch (e) {
    sendResponse({ ok: false, error: String(e) });
  }
});
