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
      <h1 className="page-title">Something went wrong</h1>
      <p className="text-sm text-muted">
        This page couldn&apos;t load. Your data is safe, so try again in a moment.
      </p>
      {error.digest && <p className="font-display tabular-nums text-xs text-muted">Reference: {error.digest}</p>}
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" onClick={reset} className="min-h-10 rounded bg-ember px-4 text-sm font-medium text-on-ember">
          Try again
        </button>
        <GameLink className="inline-flex min-h-10 items-center rounded-control border border-line-strong px-4 text-sm font-medium">
          Home
        </GameLink>
      </div>
    </main>
  );
}
