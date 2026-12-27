"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Ask" },
  { href: "/scorecard", label: "Scorecard" },
  { href: "/changes", label: "What changed" },
];

export function Nav({ title }: { title?: string }) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <header className="no-print sticky top-0 z-20 -mx-4 mb-10 border-b border-line bg-night/80 px-4 backdrop-blur-md sm:-mx-6 sm:px-6">
      <div className="mx-auto flex w-full max-w-[1120px] items-center justify-between gap-4 py-3">
        <Link href="/" className="group flex items-center gap-2.5">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
          <span className="font-serif text-[19px] leading-none text-ink">{title || "Ask my notes"}</span>
        </Link>
        <nav aria-label="Main navigation" className="flex items-center gap-1 text-[13px] sm:gap-2 sm:text-sm">
          {LINKS.map((l) => {
            const active = isActive(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={`relative rounded-md px-2.5 py-1.5 transition-colors ${
                  active
                    ? "text-ink"
                    : "text-muted hover:bg-panel2 hover:text-ink"
                }`}
              >
                {l.label}
                {active ? (
                  <span className="absolute inset-x-2 -bottom-[13px] h-[2px] rounded-full bg-accent" aria-hidden="true" />
                ) : null}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
