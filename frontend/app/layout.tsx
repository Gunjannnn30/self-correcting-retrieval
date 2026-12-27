import type { Metadata } from "next";
import { Inter, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { Footer } from "@/components/Footer";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://web-production-689a1fd7.up.railway.app"),
  title: {
    default: "Ask my notes",
    template: "%s · Ask my notes",
  },
  description:
    "Ask a question about my writing. You get a short answer, and the exact lines from the posts that back it up.",
  openGraph: {
    title: "Ask my notes",
    description:
      "Ask a question about my writing. You get a short answer, and the exact lines from the posts that back it up.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Ask my notes",
    description:
      "Ask a question about my writing. You get a short answer, and the exact lines from the posts that back it up.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${instrumentSerif.variable}`}>
      <body className="min-h-screen bg-night font-sans text-ink">
        <div className="mx-auto w-full max-w-[1120px] px-4 sm:px-6">{children}</div>
        <Footer />
      </body>
    </html>
  );
}
