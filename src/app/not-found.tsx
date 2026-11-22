import type { Metadata } from "next";
import { GameLink } from "@/components/game-switch";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-12 text-center">
      <p className="text-sm font-medium text-foreground/70">404</p>
      <h1 className="text-2xl font-bold">Lost in the Mortal Realms</h1>
      <p className="text-sm text-foreground/70">
        That page doesn&apos;t exist, or the game has been removed.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <GameLink className="rounded bg-foreground px-4 py-2 text-sm font-medium text-background">Home</GameLink>
        <GameLink path="/games" className="rounded border border-black/20 px-4 py-2 text-sm font-medium dark:border-white/25">All games</GameLink>
        <GameLink path="/stats" className="rounded border border-black/20 px-4 py-2 text-sm font-medium dark:border-white/25">Stats</GameLink>
      </div>
    </main>
  );
}
