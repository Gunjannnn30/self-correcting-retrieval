import Link from "next/link";

interface StateCardProps {
  label?: string;
  heading: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  traceId?: string;
  tone?: "neutral" | "error";
  children?: React.ReactNode;
}

export function StateCard({
  label,
  heading,
  body,
  actionLabel,
  onAction,
  traceId,
  tone = "neutral",
  children,
}: StateCardProps) {
  const isError = tone === "error";
  return (
    <section
      role={isError ? "alert" : "status"}
      className={`rounded-card border bg-panel p-6 ${
        isError ? "border-bad/40 border-l-[3px] border-l-bad" : "border-line"
      }`}
    >
      {isError && label ? (
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-bad">{label}</p>
      ) : null}
      <h2 className={`text-ink ${isError ? "text-[17px] font-semibold" : "font-serif text-[22px] leading-snug"}`}>
        {heading}
      </h2>
      <p className="mt-2 max-w-xl text-sm text-muted">{body}</p>
      {children}
      {actionLabel && onAction ? (
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={onAction}
            className="rounded-ctl bg-accent px-4 py-2 text-[13px] font-semibold text-night transition-colors hover:bg-[#e7b073]"
          >
            {actionLabel}
          </button>
          {traceId ? (
            <Link
              href={`/trace/${encodeURIComponent(traceId)}`}
              className="text-[12px] text-faint underline decoration-line2 underline-offset-4 transition-colors hover:text-muted"
            >
              Open trace {traceId}
            </Link>
          ) : null}
        </div>
      ) : traceId ? (
        <div className="mt-5">
          <Link
            href={`/trace/${encodeURIComponent(traceId)}`}
            className="text-[12px] text-faint underline decoration-line2 underline-offset-4 transition-colors hover:text-muted"
          >
            Open trace {traceId}
          </Link>
        </div>
      ) : null}
    </section>
  );
}
