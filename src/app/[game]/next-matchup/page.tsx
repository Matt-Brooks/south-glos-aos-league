import { routeGame, type GameParams } from "@/lib/game-route";
import { GAME_LABELS, gamePath } from "@/lib/game-scope";
import type { Metadata } from "next";
import Link from "next/link";
import { SampleSize } from "@/components/sample-size";
import { withDb } from "@/db";
import * as schema from "@/db/schema";
import { formatDate } from "@/lib/format";
import { suggestFactionPairings, suggestPairings } from "@/lib/fun/matchups";
import { fetchGames } from "@/lib/games";
import { playersIn } from "@/lib/stats/scope";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Next matchup" };

type Params = Record<string, string | string[] | undefined>;
const many = (value: string | string[] | undefined) =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

export default async function NextMatchupPage({
  params: routeParams,
  searchParams,
}: {
  params: GameParams;
  searchParams: Promise<Params>;
}) {
  const game = await routeGame(routeParams);
  const params = await searchParams;
  const showFactions = params.factions === "1";
  const [games, playerRows] = await withDb((db) =>
    Promise.all([fetchGames(db, game), db.select().from(schema.players)]),
  );
  const members = playerRows.filter((p) => p.isLeagueMember).map((p) => p.name);
  const options = [...new Set([...members, ...playersIn(game, games)])].sort((a, b) => a.localeCompare(b));
  const chosen = params.set === "1"
    ? many(params.players).filter((name) => options.includes(name))
    : members;
  const pairings = suggestPairings(game, games, chosen);
  const lowest = pairings[0]?.n;

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
      <h1 className="text-2xl font-bold">Next matchup</h1>

      <form method="get" className="space-y-3 rounded-lg border border-black/10 p-3 dark:border-white/15">
        <input type="hidden" name="set" value="1" />
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Who&apos;s available?</legend>
          <div className="grid grid-cols-2 gap-x-3">
            {options.map((name) => (
              <label key={name} className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" name="players" value={name} defaultChecked={chosen.includes(name)} className="size-5" />
                {name}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" name="factions" value="1" defaultChecked={showFactions} className="size-5" />
          Suggest faction pairings for variety
        </label>
        <button type="submit" className="min-h-11 rounded bg-foreground px-4 text-sm font-medium text-background">
          Update suggestions
        </button>
      </form>

      {pairings.length === 0 ? (
        <p className="text-sm text-foreground/70">Choose at least two players.</p>
      ) : (
        <ol className="space-y-2" data-testid="pairings">
          {pairings.map((pair) => {
            const factions = showFactions ? suggestFactionPairings(game, games, pair.a, pair.b) : [];
            return (
              <li
                key={`${pair.a}-${pair.b}`}
                data-testid={`pairing-${pair.a}-${pair.b}`}
                className={`space-y-1 rounded-lg border p-3 ${pair.n === lowest ? "border-foreground" : "border-black/10 dark:border-white/15"}`}
              >
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{pair.a} v {pair.b}</span>
                  {pair.n === lowest && <span className="rounded bg-foreground px-1.5 py-0.5 text-xs font-medium text-background">Suggested</span>}
                </p>
                <p className="flex flex-wrap items-center gap-2 text-sm text-foreground/70">
                  {pair.n === 0
                    ? "Not played yet"
                    : <>Played {pair.n} {pair.n === 1 ? "time" : "times"}, last on {formatDate(pair.lastPlayed!)} <SampleSize n={pair.n} compact /></>}
                </p>
                {showFactions && (
                  factions.length > 0 ? (
                    <ul className="text-sm">
                      {factions.map((f) => (
                        <li key={`${f.aFaction}-${f.bFaction}`} className="break-words">
                          {pair.a}&apos;s {f.aFaction} v {pair.b}&apos;s {f.bFaction}{" "}
                          <span className="text-xs text-foreground/70">
                            ({f.timesMet === 0 ? "never met" : `met ${f.timesMet} ${f.timesMet === 1 ? "time" : "times"}`})
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-foreground/70">No faction history for this pair yet.</p>
                  )
                )}
              </li>
            );
          })}
        </ol>
      )}
      {showFactions && (
        <p className="text-xs text-foreground/70">
          Faction ideas use armies each player has already fielded in {GAME_LABELS[game]} games, least-seen matchups first.
        </p>
      )}
      <p className="text-xs text-foreground/70">
        Based on {games.length} {GAME_LABELS[game]} games. See the full <Link href={gamePath(game, "/head-to-head")} className="underline underline-offset-2">head to head</Link>.
      </p>
    </main>
  );
}
