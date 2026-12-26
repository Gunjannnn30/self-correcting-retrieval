import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Self-Correcting Retrieval",
  description:
    "A retrieval system that checks every sentence against its cited passage, measures itself honestly, and repairs itself through a gated loop.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white text-[#111111]">
        <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">{children}</div>
      </body>
    </html>
  );
}
