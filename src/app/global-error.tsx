"use client";

import { useEffect } from "react";
import { LogoMark } from "@/components/brand/logo-mark";
import { SITE_NAME } from "@/lib/site";
import { fontVariables } from "./fonts";
import "./globals.css";

/**
 * Shown when the root layout itself fails, such as when the database can't be
 * reached, so there's no header or footer to fall back on. Page errors use error.tsx.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error.digest ?? "Site error");
  }, [error]);

  return (
    <html lang="en-GB" className={fontVariables}>
      <head>
        <title>{`Something went wrong | ${SITE_NAME}`}</title>
        <meta name="robots" content="noindex" />
      </head>
      <body className="antialiased">
        <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-4 px-4 py-12 text-center" role="alert">
          <LogoMark className="h-20 w-20" />
          <p className="font-display text-sm font-semibold tracking-wide text-muted uppercase">{SITE_NAME}</p>
          <h1 className="page-title">The site is having a problem</h1>
          <p className="text-sm text-muted">
            It couldn&apos;t load just now. This usually clears in a few minutes, and your games, lists and scores are safe.
          </p>
          {error.digest && <p className="font-display text-xs text-muted tabular-nums">Reference: {error.digest}</p>}
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={reset} className="min-h-10 rounded bg-ember px-4 text-sm font-medium text-on-ember">
              Try again
            </button>
            {/* A full page load, as the app's router may be what failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="inline-flex min-h-10 items-center rounded-control border border-line-strong px-4 text-sm font-medium">
              Home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
