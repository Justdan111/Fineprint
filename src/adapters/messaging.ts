// chrome.runtime adapter for the protocol in core/messages.ts.
import {
  dispatch,
  envelope,
  handlerMap,
  type BoundHandler,
  type MessageDef,
  type Role,
  type SenderInfo,
  unwrapReply,
} from "../core/messages";

/** Sends to the background, offscreen document or panels (runtime), or to a tab's content script. */
export async function send<Req, Res>(
  m: MessageDef<Req, Res>,
  payload: Req,
  opts: { tabId?: number } = {},
): Promise<Res> {
  const env = envelope(m, payload);
  let raw: unknown;
  if (m.to === "content") {
    if (opts.tabId === undefined) throw new Error(`${m.type} needs a tabId`);
    raw = await chrome.tabs.sendMessage(opts.tabId, env);
  } else {
    raw = await chrome.runtime.sendMessage(env);
  }
  return unwrapReply(m, raw);
}

const NO_RECEIVER =
  /Receiving end does not exist|Could not establish connection|message port closed|No reply to/i;

/**
 * For fire-and-forget pushes (STATE_UPDATE, ANALYSIS_UPDATE): "nobody is listening"
 * is the normal case when no side panel is open or the tab has no content script, and
 * "no reply" is what the offscreen document gives for messages that aren't its own, so
 * only those are ignored. Anything else is logged, never silently swallowed.
 */
export async function broadcast<Req>(
  m: MessageDef<Req, unknown>,
  payload: Req,
  opts: { tabId?: number } = {},
): Promise<void> {
  try {
    await send(m, payload, opts);
  } catch (e) {
    if (e instanceof Error && NO_RECEIVER.test(e.message)) return;
    console.warn(`[fineprint] ${m.type} push failed:`, e);
  }
}

/** Returns an unsubscribe function, so React effects can clean up. */
export function listen(role: Role, handlers: BoundHandler[]): () => void {
  const map = handlerMap(handlers);
  const listener = (
    msg: unknown,
    sender: chrome.runtime.MessageSender,
    sendResponse: (r: unknown) => void,
  ): boolean => {
    // By URL, not by "has no tab": the settings page runs in a normal tab. Content
    // scripts report the web page's URL, so they never pass this.
    const info: SenderInfo = {
      fromExtensionPage:
        sender.id === chrome.runtime.id && !!sender.url?.startsWith(chrome.runtime.getURL("")),
    };
    if (sender.tab?.id !== undefined) info.tabId = sender.tab.id;
    const url = sender.url ?? sender.tab?.url;
    if (url !== undefined) info.url = url;
    const pending = dispatch(map, role, msg, info);
    if (!pending) return false;
    void pending.then(sendResponse);
    return true; // keep the channel open for the async reply
  };
  chrome.runtime.onMessage.addListener(listener);
  return () => {
    chrome.runtime.onMessage.removeListener(listener);
  };
}
