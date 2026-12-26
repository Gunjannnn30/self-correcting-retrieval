import Link from "next/link";

const SUBSTACK_URL = "https://gunjanjain30.substack.com";
const REPO_URL = "https://github.com/Gunjannnn30/self-correcting-retrieval";

export function Footer() {
  return (
    <footer className="no-print mt-10 border-t border-line py-6 text-xs text-faint">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            Built by{" "}
            <a
              href={SUBSTACK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted underline decoration-line underline-offset-4 hover:text-accent"
            >
              Gunjan Jain
            </a>
            .
          </span>
          <a
            href={SUBSTACK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted hover:text-accent"
          >
            More of my writing
          </a>
        </p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link href="/#what-this-searches" className="text-muted hover:text-accent">
            The 6 posts this searches
          </Link>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted hover:text-accent"
          >
            Code
          </a>
        </p>
      </div>
    </footer>
  );
}
