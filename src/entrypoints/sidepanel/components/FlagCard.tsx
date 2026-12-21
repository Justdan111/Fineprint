import type { ReactNode } from "react";
import type { Flag } from "../../../core/types";
import { textFragmentUrl } from "../../../core/util/textFragment";
import { SEVERITY_BAR, SEVERITY_NAME, SEVERITY_TEXT } from "../../shared/ui";

function Tag({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "warn" }) {
  return (
    <span
      className={`inline-block rounded px-1.5 py-px text-[11.5px] ${
        tone === "warn"
          ? "bg-highlight text-amber-ink font-medium"
          : "bg-paper text-pencil ring-1 ring-rule"
      }`}
    >
      {children}
    </span>
  );
}

export function FlagCard({
  flag,
  extra,
  showSource,
}: {
  flag: Flag;
  extra?: ReactNode;
  showSource: boolean;
}) {
  const unverified = flag.source === "ai" && flag.verified === false;
  const tags = [
    flag.common !== undefined && (
      <Tag key="c">{flag.common ? "Common in the industry" : "Unusual"}</Tag>
    ),
    showSource && (
      <Tag key="s">{flag.source === "ai" ? "Found by AI" : "Found by offline rules"}</Tag>
    ),
    unverified && (
      <Tag key="u" tone="warn">
        Quote unverified
      </Tag>
    ),
    (flag.extraMatches ?? 0) > 0 && <Tag key="x">{`+${flag.extraMatches} similar`}</Tag>,
  ].filter(Boolean);
  const hasMore = !!(flag.longTerm || flag.action || flag.quote);
  return (
    <article
      className={`border-l-4 ${SEVERITY_BAR[flag.severity]} bg-sheet rounded-r-md px-3.5 py-3`}
      data-testid="flag-card"
      data-flag-id={flag.id}
    >
      <header className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 className="font-semibold text-[14px] leading-snug mr-auto">{flag.title}</h3>
        <span className={`text-[12px] font-medium ${SEVERITY_TEXT[flag.severity]}`}>
          {SEVERITY_NAME[flag.severity]}
        </span>
      </header>
      {tags.length > 0 && <div className="flex flex-wrap gap-1.5 mt-1.5">{tags}</div>}
      <p className="mt-1.5 leading-relaxed">{flag.plain}</p>
      {hasMore && (
        <details className="mt-2">
          <summary className="cursor-pointer text-pencil text-[13px] select-none hover:text-ink">
            {flag.quote ? "Long run, what to do and the actual wording" : "Long run and what to do"}
          </summary>
          {flag.longTerm && (
            <p className="mt-2 leading-relaxed">
              <span className="font-semibold">Long run: </span>
              {flag.longTerm}
            </p>
          )}
          {flag.action && (
            <p className="mt-2 leading-relaxed">
              <span className="font-semibold">What you can do: </span>
              {flag.action}
            </p>
          )}
          {flag.quote && (
            <>
              <blockquote
                className="mt-3 font-serif text-[15px] leading-[1.6]"
                aria-label="The actual wording"
              >
                <span className={`mark mark-${flag.severity}`}>{flag.quote}</span>
              </blockquote>
              {unverified && (
                <p className="mt-1.5 text-[12.5px] text-amber-ink">
                  Fineprint couldn't find this exact wording in the document, so the AI may have
                  paraphrased it.
                </p>
              )}
              {flag.docUrl && !unverified && (
                <a
                  className="inline-block mt-2 text-[13px] underline decoration-rule underline-offset-4 hover:decoration-ink"
                  href={textFragmentUrl(flag.docUrl, flag.quote)}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  Show it in the document ↗
                </a>
              )}
            </>
          )}
        </details>
      )}
      {extra}
    </article>
  );
}
