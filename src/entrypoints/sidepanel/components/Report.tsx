import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { send } from "../../../adapters/messaging";
import { ADD_URL, ANALYZE_TAB, errorMessage, RECORD_ACCEPTANCE } from "../../../core/messages";
import { CATEGORIES } from "../../../core/schemas";
import type { Flag, PublicTabState, Settings, Severity } from "../../../core/types";
import { formatDate } from "../../../core/util/time";
import { Button, Notice, Section, VERDICT_NAME, SEVERITY_TEXT } from "../../shared/ui";
import { FlagCard } from "./FlagCard";
import { ScoreRing } from "./ScoreRing";

type Filter = "all" | Severity;

export interface ReportProps {
  tabId: number;
  state: PublicTabState;
  settings: Settings | null;
  /** Extra controls under a flag (the Remind me form, M5). */
  flagExtra?: (flag: Flag) => ReactNode;
  /** Watch this site (M5). */
  siteActions?: ReactNode;
  /** A saved report opened from History: no actions, they'd act on the wrong tab. */
  readOnly?: boolean;
}

function useAction(): [string | null, (fn: () => Promise<unknown>) => void] {
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<unknown>) => {
    setError(null);
    fn().catch((e: unknown) => {
      setError(errorMessage(e));
    });
  };
  return [error, run];
}

export function PasteUrl({ tabId }: { tabId: number }) {
  const [url, setUrl] = useState("");
  const [error, run] = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = url.trim();
    if (!/^https?:\/\//i.test(value)) {
      run(() => Promise.reject(new Error("Paste a full link that starts with https://")));
      return;
    }
    run(async () => {
      await send(ADD_URL, { tabId, url: value });
      setUrl("");
    });
  };
  return (
    <form onSubmit={submit} className="mt-2" aria-label="Check a terms link">
      <label htmlFor="paste-url" className="block text-[13px] text-pencil mb-1.5">
        Paste a link to terms, a privacy policy or a licence to check it
      </label>
      <div className="flex gap-2">
        <input
          id="paste-url"
          type="url"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
          }}
          placeholder="https://example.com/terms"
          className="flex-1 min-w-0 rounded-md bg-sheet ring-1 ring-rule px-2.5 py-1.5 text-[13px] focus:ring-ink outline-none"
        />
        <Button type="submit" variant="primary">
          Check
        </Button>
      </div>
      {error && <p className="mt-1.5 text-[12.5px] text-redline">{error}</p>}
    </form>
  );
}

function countsLine(c: { high: number; medium: number; low: number }, docs: number): string {
  const parts = [
    c.high && `${c.high} serious`,
    c.medium && `${c.medium} worth knowing`,
    c.low && `${c.low} minor`,
  ].filter(Boolean) as string[];
  const list =
    parts.length > 1
      ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1) ?? ""}`
      : (parts[0] ?? "");
  const total = c.high + c.medium + c.low;
  return `${list} clause${total === 1 ? "" : "s"} in ${docs} document${docs === 1 ? "" : "s"}.`.replace(
    /^./,
    (m) => m.toUpperCase(),
  );
}

export function Report({
  tabId,
  state,
  settings,
  flagExtra,
  siteActions,
  readOnly = false,
}: ReportProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const [actionError, run] = useAction();
  const { scan, result } = state;

  const counts = useMemo(() => {
    const c = { all: 0, high: 0, medium: 0, low: 0 };
    for (const f of result?.flags ?? []) {
      c.all++;
      c[f.severity]++;
    }
    return c;
  }, [result]);

  const groups = useMemo(() => {
    const flags = (result?.flags ?? []).filter((f) => filter === "all" || f.severity === filter);
    const rank = { high: 0, medium: 1, low: 2 };
    return CATEGORIES.map((cat) => ({
      cat,
      flags: flags
        .filter((f) => f.category === cat)
        .sort((a, b) => rank[a.severity] - rank[b.severity]),
    })).filter((g) => g.flags.length);
  }, [result, filter]);

  const aiAvailable = !!settings?.aiEnabled;
  const analyse = (ai: boolean, confirmCost = false) => {
    run(() => send(ANALYZE_TAB, { tabId, force: true, ai, confirmCost }));
  };

  // ── Nothing here yet ──
  if (!result) {
    const detected = !!scan && (scan.agreeCount > 0 || !!scan.currentPageDoc);
    return (
      <div data-testid="report-empty">
        <h1 className="font-serif text-[22px] leading-tight">
          {detected ? "This page asks you to agree to terms" : "No terms on this page"}
        </h1>
        <p className="mt-2 text-pencil leading-relaxed">
          {detected
            ? "Fineprint can read them and point out the clauses that could cost you later."
            : "When a site asks you to agree to terms, Fineprint finds and reads them. You can also check any terms link yourself."}
        </p>
        {detected && (
          <Button variant="primary" className="mt-4" onClick={() => analyse(aiAvailable)}>
            Check these terms
          </Button>
        )}
        {actionError && <p className="mt-2 text-redline text-[13px]">{actionError}</p>}
        <div className="mt-6">
          <PasteUrl tabId={tabId} />
        </div>
      </div>
    );
  }

  const working = result.status === "working";
  return (
    <div data-testid="report" data-mode={result.mode} data-status={result.status}>
      {result.status === "error" ? (
        <>
          <h1 className="font-serif text-[22px] leading-tight">Couldn't check these terms</h1>
          <div className="mt-3">
            <Notice tone="error">{result.error}</Notice>
          </div>
        </>
      ) : (
        <header className="flex items-center gap-4">
          {result.flags.length > 0 || result.status === "done" ? (
            <ScoreRing score={result.score} verdict={result.verdict} />
          ) : null}
          <div className="min-w-0">
            <h1
              className={`font-serif text-[28px] leading-none font-semibold ${SEVERITY_TEXT[result.verdict]}`}
              data-testid="verdict"
            >
              {working && !result.flags.length ? "Reading…" : VERDICT_NAME[result.verdict]}
            </h1>
            <p className="mt-1.5 text-[13px] text-pencil">
              {result.mode === "ai" ? "AI review" : "Quick offline check"}
              {result.fromCache && result.analysedAt
                ? `, saved ${formatDate(result.analysedAt)}`
                : ""}
            </p>
          </div>
        </header>
      )}

      {working && (
        <p
          className="mt-3 text-[13px] text-pencil flex items-center gap-2"
          role="status"
          data-testid="progress"
        >
          <span className="inline-block size-2 rounded-full bg-focus animate-pulse" aria-hidden />
          {result.progress ?? "Working…"}
        </p>
      )}

      {result.status === "done" && !result.summary && counts.all > 0 && (
        <p className="mt-4 leading-relaxed" data-testid="counts-line">
          {countsLine(counts, result.docs.filter((d) => d.ok).length)}
        </p>
      )}

      {result.summary && (
        <p className="mt-4 font-serif text-[16px] leading-[1.55]" data-testid="summary">
          {result.summary}
        </p>
      )}

      {result.warnings.length > 0 && (
        <div className="mt-4 grid gap-2">
          {result.warnings.map((w) => (
            <Notice key={w} tone="warn">
              {w}
            </Notice>
          ))}
        </div>
      )}

      {result.costEstimate && (
        <div className="mt-3">
          <Button onClick={() => analyse(true, true)}>
            {`Run the AI review anyway (about ${result.costEstimate.tokens.toLocaleString("en")} tokens)`}
          </Button>
        </div>
      )}

      {result.status !== "error" && !readOnly && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button disabled={working} onClick={() => analyse(result.mode === "ai")}>
            Check again
          </Button>
          {aiAvailable && result.mode !== "ai" && (
            <Button disabled={working} onClick={() => analyse(true)}>
              Run AI review
            </Button>
          )}
          {result.status === "done" && (
            <Button
              disabled={!!scan && !scan.agreeCount && !scan.currentPageDoc}
              onClick={() => run(() => send(RECORD_ACCEPTANCE, { tabId }))}
            >
              I accepted these
            </Button>
          )}
          {siteActions}
        </div>
      )}
      {actionError && <p className="mt-2 text-redline text-[13px]">{actionError}</p>}

      {counts.all > 0 && (
        <>
          <div className="mt-6 flex flex-wrap gap-1.5" role="group" aria-label="Filter by severity">
            {(["all", "high", "medium", "low"] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                disabled={f !== "all" && counts[f] === 0}
                onClick={() => {
                  setFilter(f);
                }}
                className={`rounded-full px-3 py-1 text-[12.5px] ring-1 disabled:opacity-40 ${
                  filter === f
                    ? "bg-ink text-paper ring-ink"
                    : "bg-sheet ring-rule hover:ring-pencil"
                }`}
              >
                {f === "all"
                  ? `All ${counts.all}`
                  : `${{ high: "Serious", medium: "Worth knowing", low: "Minor" }[f]} ${counts[f]}`}
              </button>
            ))}
          </div>
          {groups.map((g) => (
            <Section key={g.cat} title={g.cat}>
              <div className="grid gap-2.5">
                {g.flags.map((f) => (
                  <FlagCard
                    key={`${f.source}-${f.id}`}
                    flag={f}
                    showSource={result.mode === "ai"}
                    extra={readOnly ? undefined : flagExtra?.(f)}
                  />
                ))}
              </div>
            </Section>
          ))}
        </>
      )}

      {result.status === "done" && counts.all === 0 && (
        <p className="mt-6 text-pencil">
          No unfavourable clauses were found in the documents Fineprint read.
        </p>
      )}

      {result.optOuts.length > 0 && (
        <Section title="Things you can switch off">
          <ul className="list-disc pl-5 grid gap-1.5 leading-relaxed">
            {result.optOuts.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </Section>
      )}

      {result.good.length > 0 && (
        <Section title="In your favour">
          <ul className="list-disc pl-5 grid gap-1.5 leading-relaxed marker:text-signoff">
            {result.good.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </Section>
      )}

      {result.docs.length > 0 && (
        <Section title="Documents read" testId="docs-read">
          <ul className="grid gap-2 text-[13px]">
            {result.docs.map((d) => (
              <li key={d.url} className="leading-snug">
                <a
                  href={d.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline decoration-rule underline-offset-4 hover:decoration-ink break-all"
                >
                  {d.title || d.url}
                </a>
                <div className={d.ok ? "text-pencil" : "text-redline"}>
                  {d.ok ? `${(d.chars ?? 0).toLocaleString("en")} characters read` : d.error}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {!readOnly && (
        <Section title="Check another document">
          <PasteUrl tabId={tabId} />
        </Section>
      )}
    </div>
  );
}
