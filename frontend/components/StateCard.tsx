import Link from "next/link";

interface StateCardProps {
  label: string;
  heading: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  traceId?: string;
}

export function StateCard({
  label,
  heading,
  body,
  actionLabel,
  onAction,
  traceId,
}: StateCardProps) {
  return (
    <section
      role={label === "Failure" ? "alert" : "status"}
      className="border border-[#d4d4ce] bg-[#f7f7f5] p-6"
    >
      <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[#525250]">
        {label}
      </p>
      <h2 className="mb-2 text-lg font-semibold text-[#111111]">{heading}</h2>
      <p className="max-w-xl text-sm text-[#111111]">{body}</p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        {actionLabel && onAction ? (
          <button
            type="button"
            onClick={onAction}
            className="border border-[#111111] bg-[#111111] px-4 py-2 text-sm font-medium text-white hover:bg-[#333330]"
          >
            {actionLabel}
          </button>
        ) : null}
        {traceId ? (
          <Link
            href={`/trace/${encodeURIComponent(traceId)}`}
            className="text-sm font-medium text-[#111111] underline underline-offset-4"
          >
            Open trace {traceId}
          </Link>
        ) : null}
      </div>
    </section>
  );
}
