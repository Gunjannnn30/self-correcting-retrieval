import { SUBSTACK_HOME } from "@/lib/posts";

export function Footer() {
  return (
    <footer className="no-print mt-24 border-t border-line">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-3 px-4 py-8 text-xs text-faint sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          Built by{" "}
          <a
            href={SUBSTACK_HOME}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted underline decoration-line2 underline-offset-4 transition-colors hover:text-accent hover:decoration-accent"
          >
            Gunjan Jain
          </a>
          . The answers come from six posts and nothing else.
        </p>
        <div className="flex items-center gap-4">
          <a
            href={SUBSTACK_HOME}
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors hover:text-accent"
          >
            More of my writing
          </a>
          <span className="text-line2" aria-hidden="true">
            /
          </span>
          <a
            href="https://github.com/Gunjannnn30/self-correcting-retrieval"
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors hover:text-accent"
          >
            Code
          </a>
        </div>
      </div>
    </footer>
  );
}
