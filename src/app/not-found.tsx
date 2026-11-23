import type { Metadata } from "next";
import { GameLink } from "@/components/game-switch";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-12 text-center">
      <p className="text-sm font-medium text-muted">404</p>
      <h1 className="page-title">Lost in the Mortal Realms</h1>
      <p className="text-sm text-muted">
        That page doesn&apos;t exist, or the game has been removed.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <GameLink className="rounded bg-ember px-4 py-2 text-sm font-medium text-on-ember">Home</GameLink>
        <GameLink path="/games" className="rounded-control border border-line-strong px-4 py-2 text-sm font-medium">All games</GameLink>
        <GameLink path="/insights" className="rounded-control border border-line-strong px-4 py-2 text-sm font-medium">Insights</GameLink>
      </div>
    </main>
  );
}
