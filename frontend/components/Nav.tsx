"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Nav({ title }: { title?: string }) {
  const pathname = usePathname();
  const isAsk = pathname === "/";
  const isScorecard = pathname.startsWith("/scorecard");
  const isChanges = pathname.startsWith("/changes");

  const linkClass = (active: boolean) =>
    `relative flex h-14 items-center whitespace-nowrap text-[13px] sm:text-sm ${
      active
        ? "font-medium text-ink"
        : "text-muted hover:text-ink"
    }`;

  return (
    <header
      className="no-print sticky top-0 z-30 -mx-4 mb-8 border-b border-line px-4 backdrop-blur-md sm:-mx-6 sm:px-6"
      style={{ backgroundColor: "color-mix(in srgb, var(--color-base) 82%, transparent)" }}
    >
      <div className="flex h-14 items-center justify-between gap-4">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 font-serif-display text-[19px] leading-none text-ink hover:text-accent"
        >
          <span
            aria-hidden="true"
            className="inline-block h-1.5 w-1.5 rounded-full bg-accent"
          />
          <span>{title || "Ask the notes"}</span>
        </Link>

        <nav aria-label="Main navigation" className="flex items-center gap-4 sm:gap-7">
          <Link
            href="/"
            aria-current={isAsk ? "page" : undefined}
            className={linkClass(isAsk)}
          >
            Ask
            {isAsk ? (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] bg-accent"
              />
            ) : null}
          </Link>
          <Link
            href="/scorecard"
            aria-current={isScorecard ? "page" : undefined}
            className={linkClass(isScorecard)}
          >
            Scorecard
            {isScorecard ? (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] bg-accent"
              />
            ) : null}
          </Link>
          <Link
            href="/changes"
            aria-current={isChanges ? "page" : undefined}
            className={linkClass(isChanges)}
          >
            What changed
            {isChanges ? (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] bg-accent"
              />
            ) : null}
          </Link>
        </nav>
      </div>
    </header>
  );
}
