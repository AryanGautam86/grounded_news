import type { Metadata } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";

import LiveStatus from "@/components/LiveStatus";
import Tracker from "@/components/Tracker";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const serif = Newsreader({ variable: "--font-serif", subsets: ["latin"], weight: ["500", "600", "700"] });

export const metadata: Metadata = {
  title: "Grounded: AI news, checked against its sources",
  description:
    "AI and tech news from X and the web, refreshed every 10 minutes. Duplicate coverage is merged, and every summary line cites the sources it came from.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${serif.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <Suspense fallback={null}>
          <Tracker />
        </Suspense>

        <header className="border-b border-line bg-paper/90 backdrop-blur supports-[backdrop-filter]:bg-paper/75 sticky top-0 z-20">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
            <Link href="/" className="group flex items-baseline gap-2">
              <span className="headline text-2xl font-bold tracking-tight">
                Grounded<span className="text-accent">.</span>
              </span>
              <span className="hidden text-sm text-muted sm:inline">AI news, checked against its sources</span>
            </Link>
            <nav className="flex shrink-0 items-center gap-4 text-sm sm:gap-5">
              <Suspense fallback={<span className="text-muted">Live</span>}>
                <LiveStatus />
              </Suspense>
              <Link href="/about" className="text-muted hover:text-ink"><span className="hidden sm:inline">How it works</span><span className="sm:hidden">About</span></Link>
            </nav>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-7">{children}</main>

        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-3 px-5 py-6 text-xs text-muted">
            <span>Sources: X, The Verge, Ars Technica, WIRED, MIT Technology Review, Google News, Hacker News.</span>
            <span>
              No accounts, no cookies, anonymous analytics only ·{" "}
              <a href="https://github.com/AryanGautam86/grounded_news" className="underline hover:text-ink">source code</a>
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
