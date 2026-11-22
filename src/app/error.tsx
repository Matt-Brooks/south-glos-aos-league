"use client";

import { GameLink } from "@/components/game-switch";
import { useEffect } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error.digest ?? "Page error");
  }, [error]);

  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-12 text-center" role="alert">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="text-sm text-foreground/70">
        This page couldn&apos;t load. Your data is safe, so try again in a moment.
      </p>
      {error.digest && <p className="font-mono text-xs text-foreground/70">Reference: {error.digest}</p>}
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" onClick={reset} className="min-h-10 rounded bg-foreground px-4 text-sm font-medium text-background">
          Try again
        </button>
        <GameLink className="inline-flex min-h-10 items-center rounded border border-black/20 px-4 text-sm font-medium dark:border-white/25">
          Home
        </GameLink>
      </div>
    </main>
  );
}
