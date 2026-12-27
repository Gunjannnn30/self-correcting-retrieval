import { POSTS } from "@/lib/posts";

function dayMonth(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

export function PostsPanel({ heading = true }: { heading?: boolean }) {
  return (
    <section aria-label="What this searches" className="rounded-card border border-line bg-panel/60 p-5">
      {heading ? (
        <div className="mb-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">What this searches</p>
          <p className="mt-1.5 text-sm text-muted">
            Six posts, newest first. Every answer comes from these and nothing else.
          </p>
        </div>
      ) : null}
      <ul className="divide-y divide-line">
        {POSTS.map((post) => (
          <li key={post.url}>
            <a
              href={post.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col gap-1 rounded-md px-2 py-2.5 transition-colors hover:bg-panel2 sm:flex-row sm:items-baseline sm:gap-4"
            >
              <span className="num w-[92px] shrink-0 text-[12px] text-faint">{dayMonth(post.date)}</span>
              <span className="text-[15px] text-ink transition-colors group-hover:text-accent">{post.title}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
