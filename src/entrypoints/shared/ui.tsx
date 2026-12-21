import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { Severity } from "../../core/types";

type Variant = "primary" | "quiet" | "link";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-ink text-paper hover:bg-ink/90 px-3.5 py-2 rounded-md font-medium",
  quiet: "text-ink ring-1 ring-rule hover:ring-pencil px-3 py-1.5 rounded-md bg-sheet",
  link: "text-ink underline decoration-rule underline-offset-4 hover:decoration-ink",
};

export function Button({
  variant = "quiet",
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`text-[13px] disabled:opacity-50 disabled:cursor-not-allowed ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  );
}

export const SEVERITY_TEXT: Record<Severity, string> = {
  high: "text-redline",
  medium: "text-amber-ink",
  low: "text-signoff",
};

export const SEVERITY_BAR: Record<Severity, string> = {
  high: "border-redline",
  medium: "border-[#e0a800]",
  low: "border-signoff",
};

export const SEVERITY_NAME: Record<Severity, string> = {
  high: "Serious",
  medium: "Worth knowing",
  low: "Minor",
};
export const VERDICT_NAME: Record<Severity, string> = {
  high: "High risk",
  medium: "Some risk",
  low: "Low risk",
};

export function Section({
  title,
  children,
  testId,
}: {
  title: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <section className="mt-7" data-testid={testId}>
      <h2 className="text-[15px] font-semibold mb-2.5">{title}</h2>
      {children}
    </section>
  );
}

export function Notice({
  tone = "info",
  children,
}: {
  tone?: "info" | "warn" | "error";
  children: ReactNode;
}) {
  const cls =
    tone === "error"
      ? "border-redline bg-redline/5"
      : tone === "warn"
        ? "border-[#e0a800] bg-highlight/30"
        : "border-rule bg-sheet";
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`border-l-4 ${cls} px-3 py-2 rounded-r-md text-[13px] leading-snug`}
    >
      {children}
    </div>
  );
}
