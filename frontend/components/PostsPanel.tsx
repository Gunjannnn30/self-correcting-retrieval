import { formatDate } from "@/lib/format";
import { POSTS } from "@/lib/posts";

export function PostsPanel({ defaultOpen = true }: { defaultOpen?: boolean }) {
  const listContent = (
    <ul className="divide-y divide-line">
      {POSTS.map((post) => (
        <li key={post.file}>
          <a
            href={post.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col gap-1 rounded-lg px-2 py-3 hover:bg-surface sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
          >
            <span className="text-[15px] text-ink group-hover:text-accent">
              {post.title}
            </span>
            <span className="shrink-0 text-xs tabular-nums text-faint">
              {formatDate(post.date)} 2026
            </span>
          </a>
        </li>
      ))}
    </ul>
  );

  if (!defaultOpen) {
    return (
      <details id="what-this-searches" className="mt-10 border-t border-line pt-5">
        <summary className="flex cursor-pointer items-center justify-between gap-2 text-xs text-faint hover:text-muted">
          <span className="font-semibold uppercase tracking-[0.14em]">
            What this searches
          </span>
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="chevron-icon h-4 w-4 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </summary>
        <p className="mt-2 mb-3 text-sm text-muted">
          Six posts, newest first. Every answer comes from these and nothing else.
        </p>
        {listContent}
      </details>
    );
  }

  return (
    <section id="what-this-searches" aria-label="What this searches" className="mt-10 border-t border-line pt-8">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
        What this searches
      </p>
      <p className="mt-1 mb-4 text-sm text-muted">
        Six posts, newest first. Every answer comes from these and nothing else.
      </p>
      {listContent}
    </section>
  );
}
