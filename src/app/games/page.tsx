import type { Metadata } from "next";
import Link from "next/link";
import { GameHeading, gameTitle } from "@/components/game-heading";
import { SeatSummary } from "@/components/seat-summary";
import { withDb } from "@/db";
import {
  fetchGames,
  filterGamesByRules,
  parseRulesFilter,
  type RulesFilter,
} from "@/lib/games";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Games" };

const FILTERS: { value: RulesFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "index", label: "Index" },
  { value: "battletome", label: "Battletome" },
];

export default async function GamesPage({
  searchParams,
}: {
  searchParams: Promise<{ rules?: string | string[] }>;
}) {
  const { rules } = await searchParams;
  const filter = parseRulesFilter(rules);
  const allGames = await withDb((db) => fetchGames(db));
  const shown = filterGamesByRules(allGames, filter);

  return (
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-bold">Games</h1>

      <nav aria-label="Filter by rules source" className="flex flex-wrap gap-2">
        {FILTERS.map(({ value, label }) => (
          <Link
            key={value}
            href={value === "all" ? "/games" : `/games?rules=${value}`}
            aria-current={filter === value ? "true" : undefined}
            className={`rounded-full border px-3 py-1.5 text-sm ${
              filter === value
                ? "border-foreground bg-foreground text-background"
                : "border-black/20 dark:border-white/25"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>

      <p className="text-sm text-foreground/70" data-testid="game-count">
        Showing {shown.length} of {allGames.length} games
      </p>

      <ul className="grid gap-3 md:grid-cols-2">
        {shown.map((game) => (
          <li
            key={game.id}
            data-testid={`game-${game.gameNumber ?? game.id}`}
            className="space-y-3 rounded-lg border border-black/10 p-4 dark:border-white/15"
          >
            <GameHeading game={game} />
            <div className="space-y-3">
              {game.seats.map((seat) => (
                <SeatSummary key={seat.playerId} seat={seat} />
              ))}
            </div>
            <Link
              href={`/games/${game.id}`}
              className="inline-block text-sm underline underline-offset-2"
            >
              View {gameTitle(game)}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
