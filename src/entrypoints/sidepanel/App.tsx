import { useCallback, useEffect, useState } from "react";
import { send } from "../../adapters/messaging";
import { errorMessage, GET_STATE, handle, STATE_UPDATE } from "../../core/messages";
import type { PublicTabState } from "../../core/types";
import { useKeepAlive, usePanelMessages, useSettings } from "../shared/hooks";
import { Notice } from "../shared/ui";
import { History } from "./components/History";
import { Report } from "./components/Report";

/** Matches the background's VIRTUAL_TAB: a panel opened as a plain page has no tab of its own. */
const NO_TAB = -1;

export type View = "report" | "history";
const VIEWS: { id: View; label: string }[] = [
  { id: "report", label: "This page" },
  { id: "history", label: "History" },
];

function initialParams(): { pinnedTab: number | null; view: View } {
  const p = new URLSearchParams(location.search);
  const tab = p.get("tab");
  const view = p.get("view");
  return {
    pinnedTab: tab !== null && /^-?\d+$/.test(tab) ? Number(tab) : null,
    view: VIEWS.some((v) => v.id === view) ? (view as View) : "report",
  };
}

function useActiveTab(pinned: number | null): number | null {
  const [tabId, setTabId] = useState<number | null>(pinned);
  useEffect(() => {
    if (pinned !== null) return;
    void chrome.tabs.query({ active: true, currentWindow: true }).then(([t]) => {
      // Opened as a normal tab, the "active tab" is the panel itself.
      setTabId(
        t?.id !== undefined && !t.url?.startsWith(chrome.runtime.getURL("")) ? t.id : NO_TAB,
      );
    });
    const onActivated = ({ tabId: id }: { tabId: number }) => {
      setTabId(id);
    };
    chrome.tabs.onActivated.addListener(onActivated);
    return () => {
      chrome.tabs.onActivated.removeListener(onActivated);
    };
  }, [pinned]);
  return tabId;
}

export function App() {
  const [{ pinnedTab, view: firstView }] = useState(initialParams);
  const [view, setView] = useState<View>(firstView);
  const tabId = useActiveTab(pinnedTab);
  const settings = useSettings();
  const [state, setState] = useState<PublicTabState | null>(null);
  const [error, setError] = useState<string | null>(null);
  useKeepAlive();

  const load = useCallback(() => {
    if (tabId === null) return;
    send(GET_STATE, { tabId }).then(
      (s) => {
        setState(s);
        setError(null);
      },
      (e: unknown) => {
        setError(`Couldn't load this tab's report: ${errorMessage(e)}`);
      },
    );
  }, [tabId]);
  useEffect(load, [load]);

  usePanelMessages(
    () => [
      handle(STATE_UPDATE, (msg) => {
        if (msg.tabId === tabId) setState(msg.state);
        return { ok: true };
      }),
    ],
    [tabId],
  );

  return (
    <div className="min-h-screen flex flex-col">
      <nav
        className="sticky top-0 z-10 bg-paper/95 backdrop-blur border-b border-rule px-4 flex items-center gap-4"
        aria-label="Fineprint"
      >
        <span className="font-serif font-semibold text-[16px] py-3 mr-1">Fineprint</span>
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-current={view === v.id ? "page" : undefined}
            onClick={() => {
              setView(v.id);
            }}
            className={`py-3 text-[13px] border-b-2 -mb-px ${view === v.id ? "border-ink font-medium" : "border-transparent text-pencil hover:text-ink"}`}
          >
            {v.label}
          </button>
        ))}
      </nav>

      <main className="flex-1 px-4 py-5 max-w-[640px] w-full" data-testid="panel">
        {error && <Notice tone="error">{error}</Notice>}
        {view === "report" && tabId !== null && state && (
          <Report tabId={tabId} state={state} settings={settings} />
        )}
        {view === "history" && <History />}
      </main>

      <footer className="px-4 py-3 border-t border-rule text-[12.5px] text-pencil flex items-center gap-3">
        <span>Reading aid, not legal advice.</span>
        <button
          type="button"
          className="ml-auto underline underline-offset-4 decoration-rule hover:text-ink"
          onClick={() => void chrome.runtime.openOptionsPage()}
        >
          Settings
        </button>
      </footer>
    </div>
  );
}
