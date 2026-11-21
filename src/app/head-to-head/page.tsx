import type { Metadata } from "next";
import { MatrixTable } from "@/components/matrix-table";
import { SampleSize } from "@/components/sample-size";
import { StatsFilterBar } from "@/components/stats-filter-bar";
import { withDb } from "@/db";
import { fetchGames } from "@/lib/games";
import { factionMatrix, playerMatrix } from "@/lib/stats/matrix";
import {
  handbookYears,
  parseStatsFilters,
  scopeGames,
  statsHref,
} from "@/lib/stats/scope";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Head to head" };

export default async function HeadToHeadPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseStatsFilters(await searchParams);
  const allGames = await withDb((db) => fetchGames(db));
  const games = scopeGames(allGames, filters);
  const players = playerMatrix(games);
  const factions = factionMatrix(games);

  const gamesHref = (player: string, opponent: string) => {
    const query = new URLSearchParams({ player, opponent, mode: filters.mode });
    if (filters.handbook) query.set("handbook", filters.handbook);
    return `/games?${query}`;
  };

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <div className="space-y-3">
        <h1 className="text-2xl font-bold">Head to head</h1>
        <StatsFilterBar path="/head-to-head" filters={filters} handbooks={handbookYears(allGames)} />
        <p className="text-sm text-foreground/70">
          Records read as row v column, in wins, losses and ties.
        </p>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Players</h2>
        <p className="text-xs text-foreground/70">
          Select a record to see those games <SampleSize n={players.n} />
        </p>
        <MatrixTable
          matrix={players}
          corner="Player"
          testId="player-matrix"
          rowHref={(player) => statsHref(`/players/${encodeURIComponent(player)}`, filters)}
          cellHref={gamesHref}
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Factions</h2>
        <p className="text-xs text-foreground/70">
          Games with a faction on both sides <SampleSize n={factions.n} />
        </p>
        <MatrixTable
          matrix={factions}
          corner="Faction"
          testId="faction-matrix"
          verticalHeadings
          rowHref={(faction) => statsHref(`/factions/${encodeURIComponent(faction)}`, filters)}
        />
      </section>
    </main>
  );
}
