import { useCallback, useEffect, useState } from "react";
import { send } from "../../../adapters/messaging";
import {
  CHECK_NOW,
  DATA_CHANGED,
  errorMessage,
  GET_CHANGES,
  handle,
  MARK_CHANGE_READ,
  UNWATCH_SITE,
} from "../../../core/messages";
import type {
  ChangeDirection,
  DiffPart,
  Flag,
  TermsChange,
  WatchedSiteSummary,
} from "../../../core/types";
import { formatDate } from "../../../core/util/time";
import { usePanelMessages } from "../../shared/hooks";
import { Button, Notice, Section, SEVERITY_TEXT } from "../../shared/ui";

const DIRECTION: Record<ChangeDirection, { label: string; cls: string }> = {
  worse: { label: "Worse for you", cls: "text-redline" },
  better: { label: "Better for you", cls: "text-signoff" },
  neutral: { label: "No real difference", cls: "text-pencil" },
  unknown: { label: "Wording changed", cls: "text-pencil" },
};

export function useChanges() {
  const [data, setData] = useState<{
    changes: TermsChange[];
    watched: WatchedSiteSummary[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    send(GET_CHANGES, {}).then(setData, (e: unknown) => {
      setError(errorMessage(e));
    });
  }, []);
  useEffect(load, [load]);
  usePanelMessages(
    () => [
      handle(DATA_CHANGED, ({ what }) => {
        if (what === "changes") load();
        return { ok: true };
      }),
    ],
    [load],
  );
  return { data, error, load };
}

function DiffView({ parts }: { parts: DiffPart[] }) {
  // Inline diff: removed words struck through in red, added words highlighted. Text only (spec §8).
  return (
    <div
      className="font-serif text-[14.5px] leading-[1.65] whitespace-pre-wrap bg-sheet ring-1 ring-rule rounded-md px-3 py-2.5 max-h-[420px] overflow-auto"
      data-testid="diff"
    >
      {parts.map((p, i) =>
        p.type === "added" ? (
          <ins
            key={i}
            className="no-underline bg-highlight/70 rounded-sm px-0.5"
            aria-label="added"
          >
            {p.text}
          </ins>
        ) : p.type === "removed" ? (
          <del key={i} className="text-redline decoration-redline/70 px-0.5" aria-label="removed">
            {p.text}
          </del>
        ) : (
          <span key={i} className="text-pencil">
            {p.text}
          </span>
        ),
      )}
    </div>
  );
}

function FlagList({
  title,
  flags,
  tone,
}: {
  title: string;
  flags: Flag[];
  tone: "added" | "removed";
}) {
  if (!flags.length) return null;
  return (
    <div className="mt-3">
      <h4 className="text-[13px] font-semibold">{title}</h4>
      <ul className="mt-1 grid gap-1">
        {flags.map((f) => (
          <li
            key={f.id}
            className={`text-[13px] ${tone === "removed" ? "line-through text-pencil" : ""}`}
          >
            <span className={`font-medium ${tone === "added" ? SEVERITY_TEXT[f.severity] : ""}`}>
              {f.title}
            </span>
            {tone === "added" && <span className="text-pencil">{`: ${f.plain}`}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ChangeCard({
  change,
  siteTitle,
  onOpen,
}: {
  change: TermsChange;
  siteTitle: string;
  onOpen: () => void;
}) {
  const [open, setOpen] = useState(false);
  const d = DIRECTION[change.direction];
  return (
    <article
      className="bg-sheet ring-1 ring-rule rounded-md px-3.5 py-3"
      data-testid="change"
      data-direction={change.direction}
      data-read={change.read}
    >
      <header className="flex items-baseline gap-2">
        {!change.read && (
          <span
            className="size-2 rounded-full bg-redline shrink-0 self-center"
            aria-label="unread"
          />
        )}
        <h3 className="font-semibold mr-auto">{siteTitle}</h3>
        <span className="text-[12.5px] text-pencil">{formatDate(change.detectedAt)}</span>
      </header>
      <p className={`mt-1 font-medium text-[13.5px] ${d.cls}`}>{d.label}</p>
      <p className="mt-1 leading-relaxed">{change.summary}</p>
      {change.notableChanges && change.notableChanges.length > 0 && (
        <ul className="mt-2 list-disc pl-5 grid gap-1 text-[13.5px]">
          {change.notableChanges.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <FlagList title="New clauses" flags={change.addedFlags} tone="added" />
      <FlagList title="Clauses that are gone" flags={change.removedFlags} tone="removed" />
      <div className="mt-3 flex flex-wrap gap-2 items-center">
        <Button
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            if (!open && !change.read) onOpen();
          }}
        >
          {open ? "Hide what changed" : "Show what changed"}
        </Button>
        <a
          className="text-[13px] underline decoration-rule underline-offset-4 hover:decoration-ink break-all"
          href={change.docUrl}
          target="_blank"
          rel="noreferrer noopener"
        >
          Open the document ↗
        </a>
      </div>
      {open && (
        <div className="mt-3">
          <DiffView parts={change.diff} />
        </div>
      )}
    </article>
  );
}

export function Changes() {
  const { data, error, load } = useChanges();
  const [status, setStatus] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [checking, setChecking] = useState(false);

  const checkNow = () => {
    setChecking(true);
    setStatus(null);
    send(CHECK_NOW, {})
      .then(
        (r) => {
          const text =
            r.checked === 0 && r.errors.length
              ? (r.errors[0] ?? "")
              : `Checked ${r.checked} document${r.checked === 1 ? "" : "s"}: ${r.changed ? `${r.changed} changed` : "no changes"}.${r.errors.length ? ` ${r.errors.length} couldn't be read: ${r.errors[0] ?? ""}` : ""}`;
          setStatus({ tone: r.errors.length && !r.checked ? "error" : "info", text });
          load();
        },
        (e: unknown) => {
          setStatus({ tone: "error", text: errorMessage(e) });
        },
      )
      .finally(() => {
        setChecking(false);
      });
  };

  const markRead = (id: string) => {
    send(MARK_CHANGE_READ, { id }).catch((e: unknown) => {
      setStatus({ tone: "error", text: errorMessage(e) });
    });
  };

  const unwatchSite = (origin: string) => {
    send(UNWATCH_SITE, { origin }).then(load, (e: unknown) => {
      setStatus({ tone: "error", text: errorMessage(e) });
    });
  };

  const titleOf = (origin: string) =>
    data?.watched.find((w) => w.origin === origin)?.title ?? new URL(origin).host;

  return (
    <div data-testid="changes">
      <div className="flex items-baseline gap-3">
        <h1 className="font-serif text-[22px] mr-auto">Changes to terms you accepted</h1>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {status && (
        <div className="mt-3" data-testid="check-status">
          <Notice tone={status.tone}>{status.text}</Notice>
        </div>
      )}
      {data && data.changes.length === 0 && (
        <p className="mt-3 text-pencil leading-relaxed">
          {data.watched.length
            ? "No changes yet. Fineprint checks the sites below and tells you when their terms change."
            : "When you accept a site's terms, Fineprint keeps a copy and tells you if they change."}
        </p>
      )}
      <div className="mt-4 grid gap-2.5">
        {data?.changes.map((c) => (
          <ChangeCard
            key={c.id}
            change={c}
            siteTitle={titleOf(c.origin)}
            onOpen={() => markRead(c.id)}
          />
        ))}
      </div>

      <Section title="Sites you're watching" testId="watched">
        {data?.watched.length ? (
          <ul className="grid gap-2">
            {data.watched.map((w) => (
              <li
                key={w.origin}
                className="bg-sheet ring-1 ring-rule rounded-md px-3 py-2.5 flex items-start gap-3"
              >
                <div className="min-w-0 flex-1">
                  <span className="block font-medium truncate">{w.title}</span>
                  <span className="block text-[12.5px] text-pencil">
                    {`${w.docs.length} document${w.docs.length === 1 ? "" : "s"}`}
                    {w.acceptedAt
                      ? `, accepted ${formatDate(w.acceptedAt)}`
                      : `, watching since ${formatDate(w.watchedSince)}`}
                    {w.lastCheckedAt ? `, last checked ${formatDate(w.lastCheckedAt)}` : ""}
                  </span>
                </div>
                <Button
                  variant="link"
                  aria-label={`Stop watching ${w.title}`}
                  onClick={() => unwatchSite(w.origin)}
                >
                  Stop watching
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-pencil">None yet.</p>
        )}
        {!!data?.watched.length && (
          <Button className="mt-3" onClick={checkNow} disabled={checking}>
            {checking ? "Checking…" : "Check for changes now"}
          </Button>
        )}
      </Section>
    </div>
  );
}
