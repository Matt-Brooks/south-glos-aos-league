import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GameHeading } from "@/components/game-heading";
import { SeatSummary } from "@/components/seat-summary";
import { withDb } from "@/db";
import { fetchGames } from "@/lib/games";
import { isAdmin } from "@/lib/session";
import { overrideRulesSource } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Game" };

export default async function GamePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const [game] = await withDb((db) => fetchGames(db, Number(id)));
  if (!game) notFound();
  const admin = await isAdmin();

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
      <Link href="/games" className="text-sm underline underline-offset-2">
        All games
      </Link>
      <h1 className="sr-only">Game details</h1>
      <GameHeading game={game} />

      <div className="space-y-3">
        {game.seats.map((seat) => (
          <section
            key={seat.playerId}
            data-testid={`seat-${seat.player}`}
            className="space-y-3 rounded-lg border border-black/10 p-4 dark:border-white/15"
          >
            <SeatSummary seat={seat} detailed />
            {admin && seat.listId !== null && (
              <form
                // Remount after a save, as React resets forms to old defaults.
                key={seat.rulesSource ?? "unknown"}
                action={overrideRulesSource}
                className="flex flex-wrap items-end gap-2 border-t border-black/10 pt-3 dark:border-white/15"
              >
                <input type="hidden" name="gameId" value={game.id} />
                <input type="hidden" name="playerId" value={seat.playerId} />
                <label className="text-sm">
                  <span className="mb-1 block">Rules source</span>
                  <select
                    name="rulesSource"
                    defaultValue={seat.rulesSource ?? "battletome"}
                    className="rounded border border-black/20 bg-background px-2 py-1.5 dark:border-white/25"
                  >
                    <option value="index">Index</option>
                    <option value="battletome">Battletome</option>
                  </select>
                </label>
                <button
                  type="submit"
                  className="rounded bg-foreground px-3 py-1.5 text-sm font-medium text-background"
                >
                  Save and confirm
                </button>
              </form>
            )}
          </section>
        ))}
      </div>
    </main>
  );
}
