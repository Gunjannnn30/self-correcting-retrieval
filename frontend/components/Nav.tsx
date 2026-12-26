"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Nav({ title }: { title?: string }) {
  const pathname = usePathname();
  const linkClass = (active: boolean) =>
    active
      ? "font-semibold underline underline-offset-4 text-[#111111]"
      : "text-[#525250] hover:text-[#111111] hover:underline underline-offset-4";

  return (
    <header className="no-print mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-[#d4d4ce] pb-4">
      <div className="flex items-center gap-3">
        <Link href="/" className="text-lg font-semibold tracking-tight text-[#111111]">
          {title || "Ask the notes"}
        </Link>
      </div>
      <nav aria-label="Main navigation" className="flex items-center gap-6 text-sm">
        <Link href="/" className={linkClass(pathname === "/")}>
          Search
        </Link>
        <Link href="/scorecard" className={linkClass(pathname.startsWith("/scorecard"))}>
          Scorecard
        </Link>
        <Link href="/changes" className={linkClass(pathname.startsWith("/changes"))}>
          What changed
        </Link>
      </nav>
    </header>
  );
}
