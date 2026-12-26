import Link from "next/link";
import type { ReactNode } from "react";

interface StateCardProps {
  label?: string;
  heading: string;
  body: string;
  tone?: "neutral" | "error";
  actionLabel?: string;
  actionVariant?: "primary" | "ghost";
  onAction?: () => void;
  traceId?: string;
  children?: ReactNode;
}

export function StateCard({
  label,
  heading,
  body,
  tone = "neutral",
  actionLabel,
  actionVariant = "primary",
  onAction,
  traceId,
  children,
}: StateCardProps) {
  const isError = tone === "error";

  const containerStyle = isError
    ? {
        borderColor: "color-mix(in srgb, var(--color-bad) 40%, transparent)",
        borderLeftWidth: "3px",
        borderLeftColor: "var(--color-bad)",
      }
    : undefined;

  const buttonClass =
    actionVariant === "ghost"
      ? "h-10 rounded-lg border border-line bg-transparent px-4 text-sm font-medium text-muted hover:border-line-strong hover:text-ink"
      : "h-10 rounded-lg bg-accent px-5 text-sm font-semibold text-surface hover:brightness-110";

  return (
    <section
      role={isError ? "alert" : "status"}
      className="ui-card p-6"
      style={containerStyle}
    >
      {isError && label ? (
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-bad">
          {label}
        </p>
      ) : null}
      <h2 className="font-serif-display text-2xl leading-snug text-ink">{heading}</h2>
      <p className="mt-2 max-w-[60ch] text-[15px] text-muted">{body}</p>
      {children ? <div className="mt-5">{children}</div> : null}
      {actionLabel && onAction || traceId ? (
        <div className="mt-5 flex flex-wrap items-center gap-4">
          {actionLabel && onAction ? (
            <button type="button" onClick={onAction} className={buttonClass}>
              {actionLabel}
            </button>
          ) : null}
          {traceId ? (
            <Link
              href={`/trace/${encodeURIComponent(traceId)}`}
              className="text-xs text-faint hover:text-muted"
            >
              Open trace <span className="font-mono text-muted">{traceId}</span>
            </Link>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
