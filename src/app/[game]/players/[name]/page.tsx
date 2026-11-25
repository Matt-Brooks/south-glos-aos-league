import { routeGame } from "@/lib/game-route";
import { GAME_LABELS, gamePath, otherGame } from "@/lib/game-scope";
import { AdminView } from "@/components/admin-view";
import { isAdmin } from "@/lib/session";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AwardsGrid, PlayerCard } from "@/components/fun/player-card";
import { RecordTable, type RecordRow } from "@/components/record-table";
import { SampleSize } from "@/components/sample-size";
import { RoundAverageChart } from "@/components/stats-charts";
import { PointsScopeControl } from "@/components/points-scope-control";
import { StatsFilterBar } from "@/components/stats-filter-bar";
import { SummaryCardTile } from "@/components/insights/summary-card";
import { signatureUnit } from "@/lib/insight-cards/summary";
import { publicData } from "@/lib/public-data";
import { factionColour } from "@/lib/design/factions";
import { formatAverage } from "@/lib/format";
import { computeAwards } from "@/lib/fun/awards";
import { loadStatsPage } from "@/lib/stats-page";
import { wrappedHref } from "@/lib/fun/wrapped-data";
import { eloHistory } from "@/lib/stats/elo";
import { playerProfile } from "@/lib/stats/profiles";
import type { BreakdownRow } from "@/lib/stats/record";
import {
  handbookYears,
  playersIn,
  scopeGames,
  statsHref,
} from "@/lib/stats/scope";

export const dynamic = "force-dynamic";

type Params = Promise<{ game: string; name: string }>;

function decodeName(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return { title: decodeName((await params).name) };
}

function Tile({
  label,
  value,
  n,
}: {
  label: string;
  value: string;
  n: number;
}) {
  return (
    <div className="rounded-md bg-raised p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="text-xl font-bold">{value}</p>
      <SampleSize n={n} />
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h2 className="section-title">{title}</h2>
      {children}
    </section>
  );
}

export default async function PlayerPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await routeGame(params);
  const admin = await isAdmin();
  const player = decodeName((await params).name);
  const query = await searchParams;
  const other = otherGame(game);
  const [{ games: allGames, filters }, rounds, otherGames, lists] = await Promise.all([
    loadStatsPage(game, query),
    publicData.rounds(game),
    publicData.games(other),
    // Lists are Age of Sigmar only.
    game === "aos" ? publicData.armyLists(game) : Promise.resolve([]),
  ]);
  const { points } = filters;
  const playerPath = `/players/${encodeURIComponent(player)}`;
  const inOtherGame = playersIn(other, otherGames).includes(player);
  if (!playersIn(game, allGames).includes(player)) {
    // A one-game player only appears under that game, and old links still work.
    if (inOtherGame) redirect(gamePath(other, playerPath));
    notFound();
  }
  const games = scopeGames(allGames, filters);
  const profile = playerProfile(game, points, player, games, rounds);
  const isStandard = game === "aos";
  const stats = profile.rounds;
  const awards = computeAwards({ scope: game, points, games, roundsByGame: rounds });
  const signature = game === "aos" ? signatureUnit(game, points, { games, lists, cardsByList: new Map() }, player) : null;
  const rating = eloHistory(game, points, games).final.find((row) => row.player === player)?.rating ?? null;
  const topFaction = profile.byFaction[0]
    ? { name: profile.byFaction[0].key, n: profile.byFaction[0].tally.n }
    : null;

  const rows = (items: BreakdownRow[], href?: (key: string) => string): RecordRow[] =>
    items.map((row) => ({ key: row.key, tally: row.tally, href: href?.(row.key) }));
  // Season Wrapped is Age of Sigmar only, one per handbook season this player played.
  const wrappedYears = isStandard
    ? handbookYears(game, allGames.filter((item) => item.seats.some((seat) => seat.player === player)))
    : [];
  const factionHref = (faction: string) =>
    statsHref(`/factions/${encodeURIComponent(faction)}`, filters);
  const opponentHref = (name: string) =>
    statsHref(`/players/${encodeURIComponent(name)}`, filters);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div className="space-y-3">
        <Link href={statsHref("/players", filters)} className="text-sm underline underline-offset-2">
          All players
        </Link>
        <h1 className="page-title">{player}</h1>
        <AdminView show={admin} />
        {inOtherGame && (
          <Link
            href={gamePath(other, playerPath)}
            data-testid="other-game-link"
            className="inline-block text-sm underline underline-offset-2"
          >
            {player} in {GAME_LABELS[other]}
          </Link>
        )}
        {wrappedYears.length > 0 && (
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm" data-testid="wrapped-links">
            {wrappedYears.map((year) => (
              <Link key={year} href={wrappedHref(player, year, filters)} className="underline underline-offset-2">
                Wrapped {year}
              </Link>
            ))}
          </p>
        )}
        <PointsScopeControl
          game={game}
          path={playerPath}
          params={query}
          points={points}
          fullPointsGames={profile.overall.n}
        />
        <StatsFilterBar
          path={`/players/${encodeURIComponent(player)}`}
          filters={filters}
          handbooks={handbookYears(game, allGames)}
        />
      </div>

      {profile.overall.n > 0 && (
        <PlayerCard
          player={player}
          overall={profile.overall}
          rating={rating}
          topFaction={topFaction}
          awards={awards}
        />
      )}

      {signature && (
        <div className="max-w-xs">
          <SummaryCardTile card={signature} heroDataComplete />
        </div>
      )}

      <Section title="Overall">
        <RecordTable
          heading="Player"
          testId="player-overall"
          rows={[{ key: player, tally: profile.overall }]}
        />
        {profile.overall.n === 0 && (
          <p className="text-sm text-muted" data-testid="player-empty">
            {player} has no games for these filters.
          </p>
        )}
      </Section>

      {profile.overall.n > 0 && (
      <>

      <Section title="Awards">
        <p className="text-xs text-muted">
          League-wide awards for these filters. Tap one to see its rule.
        </p>
        <AwardsGrid game={game} admin={admin} player={player} awards={awards} />
      </Section>

      {profile.byFaction.length > 0 && (
        <Section title="By faction">
          <RecordTable heading="Faction" testId="by-faction" rows={rows(profile.byFaction, factionHref).map((row) => ({ ...row, accent: factionColour(row.key) }))} />
        </Section>
      )}

      {isStandard && (
        <Section title="By points level">
          <RecordTable heading="Points" testId="by-points" rows={rows(profile.byPoints)} />
        </Section>
      )}

      {isStandard && (
        <Section title="By battleplan">
          {admin && (
            <p className="text-xs text-muted" data-testid="plan-note">
              High-confidence battleplans only.{" "}
              {profile.planExcluded > 0 &&
                `${profile.planExcluded} of ${profile.overall.n} games have an uncertain or unknown plan and are not counted.`}
            </p>
          )}
          <RecordTable heading="Battleplan" testId="by-plan" rows={rows(profile.byPlan)} />
        </Section>
      )}

      <Section title="By opponent">
        <RecordTable heading="Opponent" testId="by-opponent" rows={rows(profile.byOpponent, opponentHref)} />
      </Section>

      {profile.firstTurn.n > 0 && (
      <Section title="First-turn record">
        <p className="text-xs text-muted" data-testid="first-turn-note">
          From {profile.firstTurn.n} games with a known first player
          {admin && profile.firstTurn.inferred > 0 &&
            `, including ${profile.firstTurn.inferred} where it was inferred`}
          .
          {admin && profile.firstTurn.excluded > 0 &&
            ` ${profile.firstTurn.excluded} with no first player recorded are not counted.`}
        </p>
        <RecordTable
          heading="Turn order"
          testId="first-turn"
          rows={[
            { key: "Went first", tally: profile.firstTurn.first },
            { key: "Went second", tally: profile.firstTurn.second },
          ]}
        />
      </Section>
      )}

      {isStandard && (
        <Section title="Points by round">
          {stats.gamesWithRounds === 0 ? (
            <p className="text-sm text-muted">
              None of these {stats.gamesInScope} games have round data.
            </p>
          ) : (
            <>
              <p className="text-xs text-muted" data-testid="round-note">
                Uses the {stats.gamesWithRounds} of {stats.gamesInScope} games with round data.
              </p>
              <h3 className="text-sm font-semibold">Average points per round</h3>
              <RoundAverageChart perRound={stats.perRound} player={player} />
              <h3 className="pt-2 text-sm font-semibold">Objectives v battle tactics per game</h3>
              {stats.gamesWithSplit === 0 ? (
                <p className="text-sm text-muted">
                  None of these games record the objective and tactic split.
                </p>
              ) : (
                <>
                  <p className="text-xs text-muted" data-testid="split-note">
                    Uses the {stats.gamesWithSplit} of {stats.gamesInScope} games with an
                    objective and tactic split.
                  </p>
                  <div className="grid max-w-md grid-cols-2 gap-2">
                    <Tile label="Objectives" value={formatAverage(stats.averageObjectives)} n={stats.gamesWithSplit} />
                    <Tile label="Battle tactics" value={formatAverage(stats.averageTactics)} n={stats.gamesWithSplit} />
                  </div>
                </>
              )}
            </>
          )}
        </Section>
      )}
      </>
      )}
    </main>
  );
}
