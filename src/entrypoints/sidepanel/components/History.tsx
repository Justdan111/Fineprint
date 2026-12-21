import { useCallback, useEffect, useState } from "react";
import { send } from "../../../adapters/messaging";
import {
  DATA_CHANGED,
  DELETE_HISTORY,
  errorMessage,
  GET_HISTORY,
  handle,
  OPEN_SAVED,
} from "../../../core/messages";
import type { AnalysisResult, HistoryEntry } from "../../../core/types";
import { formatDate } from "../../../core/util/time";
import { usePanelMessages } from "../../shared/hooks";
import { Button, Notice, SEVERITY_TEXT, VERDICT_NAME } from "../../shared/ui";
import { Report } from "./Report";

export function History() {
  const [items, setItems] = useState<HistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ entry: HistoryEntry; result: AnalysisResult } | null>(null);

  const load = useCallback(() => {
    send(GET_HISTORY, {}).then(setItems, (e: unknown) => {
      setError(errorMessage(e));
    });
  }, []);
  useEffect(load, [load]);
  usePanelMessages(
    () => [
      handle(DATA_CHANGED, ({ what }) => {
        if (what === "history") load();
        return { ok: true };
      }),
    ],
    [load],
  );

  const remove = (host?: string) => {
    send(DELETE_HISTORY, host === undefined ? {} : { host }).then(load, (e: unknown) => {
      setError(errorMessage(e));
    });
  };

  const openSaved = (entry: HistoryEntry) => {
    if (!entry.cacheKey) return;
    send(OPEN_SAVED, { cacheKey: entry.cacheKey }).then(
      (result) => {
        if (result) setOpen({ entry, result });
        else
          setError(
            "That saved report has been cleared from the cache. Visit the site again to recheck it.",
          );
      },
      (e: unknown) => {
        setError(errorMessage(e));
      },
    );
  };

  if (open) {
    return (
      <div>
        <Button variant="link" onClick={() => setOpen(null)}>
          ← Back to history
        </Button>
        <p className="mt-3 text-[13px] text-pencil">
          {open.entry.host}, checked {formatDate(open.entry.at)}
        </p>
        <div className="mt-3">
          <Report
            tabId={-1}
            state={{ scan: null, result: { ...open.result, fromCache: true } }}
            settings={null}
            readOnly
          />
        </div>
      </div>
    );
  }

  return (
    <div data-testid="history">
      <h1 className="font-serif text-[22px]">Sites you've checked</h1>
      {error && (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {items?.length === 0 && (
        <p className="mt-3 text-pencil">
          Nothing yet. Sites appear here after Fineprint checks their terms.
        </p>
      )}
      <ul className="mt-4 grid gap-2">
        {items?.map((h) => (
          <li
            key={h.host}
            className="bg-sheet rounded-md ring-1 ring-rule px-3 py-2.5 flex items-start gap-3"
          >
            <button
              type="button"
              className="text-left min-w-0 flex-1"
              onClick={() => openSaved(h)}
              disabled={!h.cacheKey}
            >
              <span className="block font-medium truncate">{h.host}</span>
              <span className="block text-[12.5px] text-pencil truncate">{h.title}</span>
              <span className="block text-[12.5px] mt-0.5">
                <span className={`font-medium ${SEVERITY_TEXT[h.verdict]}`}>
                  {VERDICT_NAME[h.verdict]}
                </span>
                <span className="text-pencil">
                  {`, score ${h.score}, ${h.flags} flags, ${h.mode === "ai" ? "AI review" : "offline check"}, ${formatDate(h.at)}`}
                  {h.accepted ? ", accepted" : ""}
                  {h.watched ? ", watched" : ""}
                </span>
              </span>
            </button>
            <Button
              variant="link"
              aria-label={`Remove ${h.host} from history`}
              onClick={() => remove(h.host)}
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
      {!!items?.length && (
        <Button className="mt-4" onClick={() => remove()}>
          Clear history
        </Button>
      )}
    </div>
  );
}
