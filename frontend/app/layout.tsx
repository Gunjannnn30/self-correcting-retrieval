import type { Metadata } from "next";
import { Instrument_Serif, Inter } from "next/font/google";
import { Footer } from "@/components/Footer";
import "./globals.css";

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Self-Correcting Retrieval",
    template: "%s | Self-Correcting Retrieval",
  },
  description:
    "Ask a question about my writing. You get a short answer, and the exact lines from the posts that back it up.",
  openGraph: {
    title: "Self-Correcting Retrieval",
    description:
      "Ask a question about my writing. You get a short answer, and the exact lines from the posts that back it up.",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${instrumentSerif.variable} ${inter.variable}`}>
      <body className="min-h-screen bg-base text-ink font-sans antialiased">
        <div className="mx-auto flex min-h-screen max-w-[1120px] flex-col px-4 sm:px-6">
          <main className="flex-1 py-6">{children}</main>
          <Footer />
        </div>
      </body>
    </html>
  );
}
