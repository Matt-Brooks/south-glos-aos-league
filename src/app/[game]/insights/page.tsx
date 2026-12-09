import { routeGame, type GameParams } from "@/lib/game-route";
import { gamePath } from "@/lib/game-scope";
import { AdminView } from "@/components/admin-view";
import { isAdmin } from "@/lib/session";
import type { Metadata } from "next";
import Link from "next/link";
import {
  InsightCard,
  RateBars,
  Split,
  ValueBars,
} from "@/components/insights/insight-card";
import { SampleSize } from "@/components/sample-size";
import { PointsScopeControl } from "@/components/points-scope-control";
import { SummaryCardGroup } from "@/components/insights/summary-card";
import { heroDataComplete, summaryCards } from "@/lib/insight-cards/summary";
import { StatsFilterBar } from "@/components/stats-filter-bar";
import { publicData } from "@/lib/public-data";
import { formatAverage, formatPercent } from "@/lib/format";
import {
  CLOSE_MARGIN,
  battleplanInsight,
  firstTurnInsight,
  objectivesInsight,
  pointsLevelInsight,
} from "@/lib/insight-cards/game-insights";
import { VP_PER_TACTIC, tacticLevelsInsight, tacticsInsight } from "@/lib/insight-cards/tactics";
import { TACTIC_LEVELS } from "@/lib/tactics/levels";
import {
  buildRoundGames,
  roundSwings,
  roundTwoLeaders,
  underdogInsight,
} from "@/lib/insight-cards/underdog";
import { compareRulesSources, type RulesGroup } from "@/lib/insights";
import { loadStatsPage } from "@/lib/stats-page";
import { UsageTable } from "@/components/usage-table";
import { battleplanUsage, tacticCardUsage } from "@/lib/stats/reference-usage";
import type { BreakdownRow } from "@/lib/stats/record";
import {
  handbookYears,
  scopeGames,
  statsHref,
} from "@/lib/stats/scope";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Insights" };

const share = (part: number, whole: number) =>
  whole === 0 ? "n/a" : formatPercent(part / whole);
const gameCount = (n: number) => `${n} ${n === 1 ? "game" : "games"}`;

function GroupStats({ title, group }: { title: string; group: RulesGroup }) {
  return (
    <div
      data-testid={`rules-${group.rulesSource}`}
      className="rounded-md bg-raised p-3"
    >
      <p className="font-semibold">{title}</p>
      <SampleSize n={group.n} unit="list use" />
      <dl className="mt-2 space-y-2">
        <div>
          <dt className="text-xs text-muted">Win rate</dt>
          <dd className="text-xl font-bold">{formatPercent(group.winRate)}</dd>
          <dd className="text-xs text-muted">
            {group.wins}W {group.ties}T {group.losses}L
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Average score</dt>
          <dd className="text-xl font-bold">{formatAverage(group.averageScore)}</dd>
          <dd><SampleSize n={group.scoredN} unit="scored list use" /></dd>
        </div>
      </dl>
    </div>
  );
}

const rateRows = (rows: BreakdownRow[], href?: (key: string) => string | undefined) =>
  rows.map((row) => ({ key: row.key, tally: row.tally, href: href?.(row.key) }));

const th = "px-2 py-1 text-right text-xs font-semibold whitespace-nowrap";
const td = "px-2 py-1 text-right align-top tabular-nums whitespace-nowrap";
const stickyHead = "sticky left-0 bg-surface px-2 py-1 text-left text-xs font-semibold";
const stickyCell = "sticky left-0 max-w-32 bg-surface px-2 py-1 text-left align-top font-medium break-words";

export default async function InsightsPage({
  params,
  searchParams,
}: {
  params: GameParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await routeGame(params);
  const admin = await isAdmin();
  const query = await searchParams;
  const [{ games: allGames, filters }, rounds, scoredTactics, lists, cardsByList] = await Promise.all([
    loadStatsPage(game, query),
    publicData.rounds(game),
    publicData.tacticsScored(game),
    publicData.armyLists(game),
    publicData.listCardNames(game),
  ]);
  const { points } = filters;
  const games = scopeGames(allGames, filters);
  const isStandard = game === "aos";
  const roundGames = buildRoundGames(game, points, games, rounds);

  const first = firstTurnInsight(game, points, games);
  const underdog = underdogInsight(game, points, roundGames);
  const leaders = roundTwoLeaders(game, points, roundGames);
  const swings = roundSwings(game, points, roundGames);
  const topSwing = swings[0]?.swing ?? 0;
  const plans = battleplanInsight(game, points, games);
  const tactics = tacticsInsight(game, points, games, lists, roundGames, scoredTactics);
  const tacticLevels = isStandard
    ? tacticLevelsInsight(game, points, games, roundGames, scoredTactics)
    : null;
  const busiestTacticRound = tacticLevels?.rounds.reduce<(typeof tacticLevels.rounds)[number] | null>(
    (best, row) => (best === null || row.levels > best.levels ? row : best),
    null,
  );
  const objectives = objectivesInsight(game, points, roundGames);
  const levels = pointsLevelInsight(game, points, games);
  const rules = compareRulesSources(game, points, games);
  // Spearhead has no lists, so only its game cards have data.
  const summary = summaryCards(game, points, { games, lists, cardsByList }, new Date());
  const planUsage = battleplanUsage(game, points, games);
  const cardUsage = tacticCardUsage(game, points, games, cardsByList);
  const heroesKnown = heroDataComplete(lists);

  const biggestComeback = underdog.comebacks[0];
  const bestCombined = Math.max(0, ...plans.rows.map((row) => row.averageCombined ?? 0));
  const topPlans = plans.rows.filter((row) => row.averageCombined === bestCombined);
  const topPicks = tactics.rows.filter((row) => row.picks === tactics.rows[0]?.picks);
  const topLevelScore = Math.max(0, ...levels.map((row) => row.averageScore ?? 0));
  const topLevel = levels.find((row) => row.averageScore === topLevelScore);
  const maxObjective = Math.max(
    1,
    ...objectives.players.map((p) => p.averageObjectives + p.averageTactics),
  );
  const levelPlayers = [
    ...new Set(levels.flatMap((row) => row.players.map((player) => player.key))),
  ].sort();

  const coverage = isStandard
    ? [
        `Round analysis uses ${roundGames.length} of ${games.length} games.`,
        `The objective and tactic split covers ${objectives.n} of ${games.length} games.`,
        `Battleplan splits use the ${plans.n} games with a High-confidence plan.`,
        `Named tactic scoring exists for ${tactics.namedGames} ${tactics.namedGames === 1 ? "game" : "games"}.`,
      ]
    : [`A first player is recorded for ${first.n} of ${games.length} games.`];

  const playerHref = (name: string) =>
    statsHref(`/players/${encodeURIComponent(name)}`, filters);
  const factionHref = (name: string) =>
    name === "Not recorded"
      ? undefined
      : statsHref(`/factions/${encodeURIComponent(name)}`, filters);

  return (
    <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
      <h1 className="page-title">Insights</h1>
      <PointsScopeControl game={game} path="/insights" params={query} points={points} fullPointsGames={games.length} />
      <StatsFilterBar path="/insights" filters={filters} handbooks={handbookYears(game, allGames)} />
      <p className="text-sm text-muted" data-testid="stats-scope">
        Based on {gameCount(games.length)}
      </p>
      {admin && (
        <aside className="space-y-1 rounded-lg bg-raised px-3 py-2.5 text-sm" data-testid="coverage">
          <AdminView show />
          <ul className="list-disc pl-5 text-xs">
            {coverage.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </aside>
      )}

      {summary && (
        <div className="space-y-5" data-testid="summary-cards">
          <SummaryCardGroup title="Units" cards={summary.units} heroDataComplete={heroesKnown} testId="summary-units" />
          <SummaryCardGroup title="Lists" cards={summary.lists} heroDataComplete={heroesKnown} testId="summary-lists" />
          <SummaryCardGroup title="Games" cards={summary.games} heroDataComplete={heroesKnown} testId="summary-games" />
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <InsightCard
            admin={admin}
          id="first-turn"
          title="First versus second turn"
          headline={
            first.n === 0
              ? "No games in this view record a first player."
              : `The player who went first won ${first.overall.wins} of ${first.n} games (${formatPercent(first.overall.winRate)}).`
          }
          n={first.n}
          method={
            <>
                Compares the win rate of whoever took the first turn. First player is recorded once
                per game, although turn order can change each round. Games with no recorded first
                player are left out.
              </>
          }
          adminNote={
            <>
                Sources: {first.recorded} from BG Stats, {first.inferred} inferred
                {first.missing > 0 ? <>, and {first.missing} games with no first player are left out</> : ""}.
              </>
          }
        >
          <RateBars rows={[{ key: "Went first", tally: first.overall }]} />
          <Split title="By player" open>
            <RateBars rows={rateRows(first.byPlayer, playerHref)} />
          </Split>
          <Split title="By faction">
            <RateBars rows={rateRows(first.byFaction, factionHref)} />
          </Split>
          {isStandard && (
            <Split title={`By battleplan (${first.n - first.planExcluded} games)`}>
              <RateBars rows={rateRows(first.byPlan)} />
            </Split>
          )}
        </InsightCard>

        {isStandard && (
          <InsightCard
            admin={admin}
            id="underdog"
            title="Underdog analysis"
            headline={
              underdog.n === 0
                ? "No round data in this view."
                : `The player behind won ${underdog.won} of ${underdog.n} rounds (${share(underdog.won, underdog.n)}), and ${underdog.comebacks.length} of ${underdog.decisiveGames} winners came from behind.`
            }
            n={underdog.n}
            unit="rounds with an underdog"
            method={
              <>
                The underdog is whoever is behind on cumulative score before a round. Round 1 and
                the {underdog.levelRounds} rounds that started level have no underdog. A comeback is
                a game won by a player who trailed at the start of a round. This uses{" "}
                {gameCount(underdog.games)} with all five rounds recorded.
              </>
            }
            adminNote={
              <>Rounds in one game aren&apos;t independent.</>
            }
          >
            <ValueBars
              rows={underdog.byRound.map((row) => ({
                key: `Underdog won round ${row.round}`,
                value: row.n === 0 ? 0 : row.won / row.n,
                max: 1,
                display: `${share(row.won, row.n)} (${row.won} of ${row.n})`,
                n: row.n,
              }))}
            />
            <p className="text-xs">
              Rounds overall: {underdog.won} won, {underdog.tied} tied, {underdog.lost} lost. The
              player behind went on to win the game after {underdog.wonGame} of {underdog.n}{" "}
              ({share(underdog.wonGame, underdog.n)}) of those rounds.
            </p>
            <Split title={<>Comebacks <SampleSize n={underdog.comebacks.length} compact /></>} open>
              {biggestComeback ? (
                <ValueBars
                  rows={underdog.comebacks.map((comeback) => ({
                    key: `${comeback.label}: ${comeback.winner} beat ${comeback.loser}`,
                    value: comeback.deficit,
                    max: biggestComeback.deficit,
                    display: `from ${comeback.deficit} VP behind`,
                  }))}
                />
              ) : (
                <p className="text-xs text-muted">No winner came from behind.</p>
              )}
            </Split>
          </InsightCard>
        )}

        {isStandard && (
          <InsightCard
            admin={admin}
            id="comebacks"
            title="Comebacks and swing rounds"
            headline={
              leaders.n === 0
                ? "No round data in this view."
                : `The leader after round 2 won ${leaders.won} of ${leaders.n} games, drew ${leaders.drew} and lost ${leaders.lost}.`
            }
            n={leaders.n}
            method={
              <>
                The round 2 leader is whoever has the higher cumulative score after round 2. A swing
                is the VP gap between the players in a single round.
              </>
            }
            adminNote={
              <>A swing shows how far a round moved the score, not why.</>
            }
          >
            <ValueBars
              rows={[
                { key: "Round 2 leader won", value: leaders.won, max: leaders.n, display: `${leaders.won} (${share(leaders.won, leaders.n)})` },
                { key: "Round 2 leader drew", value: leaders.drew, max: leaders.n, display: `${leaders.drew} (${share(leaders.drew, leaders.n)})` },
                { key: "Round 2 leader lost", value: leaders.lost, max: leaders.n, display: `${leaders.lost} (${share(leaders.lost, leaders.n)})` },
              ]}
            />
            <Split title={<>Led after round 2 and lost <SampleSize n={leaders.blown.length} compact /></>} open>
              <ul className="space-y-1 text-xs" data-testid="blown-leads">
                {leaders.blown.map((game) => (
                  <li key={game.gameId}>
                    <Link href={gamePath(filters.game, `/games/${game.gameId}`)} className="font-medium underline underline-offset-2">
                      {game.label}
                    </Link>
                    : {game.player} led by {game.lead}, {game.winner} won
                  </li>
                ))}
                {leaders.blown.length === 0 && <li className="text-muted">None.</li>}
              </ul>
            </Split>
            <Split title="Biggest single-round swings" open>
              <ValueBars
                rows={swings.slice(0, 5).map((swing) => ({
                  key: `${swing.label} R${swing.round}: ${swing.player} ${swing.scored}-${swing.conceded} ${swing.opponent}${swing.flippedLead ? " (took the lead)" : ""}`,
                  value: swing.swing,
                  max: topSwing,
                  display: `${swing.swing} VP`,
                }))}
              />
            </Split>
          </InsightCard>
        )}

        {isStandard && (
          <InsightCard
            admin={admin}
            id="battleplans"
            title="Battleplan analysis"
            headline={
              topPlans.length === 0
                ? "No games in this view have a recorded battleplan."
                : `${topPlans.map((row) => row.plan).join(" and ")} had the highest average combined score, at ${formatAverage(bestCombined)} VP from ${gameCount(topPlans.reduce((sum, row) => sum + row.n, 0))}.`
            }
            n={plans.n}
            method={
              <>
                Combined score is both players&apos; final VP added together, averaged across the
                games on that plan. Only games with a confirmed battleplan are included.
              </>
            }
            adminNote={
              <>
                Only High-confidence plans are counted, so {plans.excluded} games with an uncertain
                or unknown plan are left out. Points level and players differ between plans.
              </>
            }
          >
            <ValueBars
              rows={plans.rows.map((row) => ({
                key: row.plan,
                value: row.averageCombined ?? 0,
                max: bestCombined,
                display: `${formatAverage(row.averageCombined)} VP`,
                n: row.n,
              }))}
            />
            <Split title="First-player win rate by plan">
              <RateBars rows={plans.rows.map((row) => ({ key: row.plan, tally: row.first }))} />
            </Split>
            <Split title="Faction win rates by plan">
              <div className="space-y-3">
                {plans.rows.map((row) => (
                  <div key={row.plan}>
                    <h3 className="mb-1 text-xs font-semibold">{row.plan}</h3>
                    <RateBars rows={rateRows(row.factions, factionHref)} />
                  </div>
                ))}
              </div>
            </Split>
          </InsightCard>
        )}

        {isStandard && (
          <InsightCard
            admin={admin}
            id="tactics"
            title="Battle tactics"
            headline={
              topPicks.length === 0
                ? "No tactics recorded in this view."
                : `${topPicks.map((row) => row.tactic).join(" and ")} ${topPicks.length === 1 ? "was" : "were"} picked most, in ${topPicks[0].picks} of ${tactics.n} lists (${formatPercent(topPicks[0].pickRate)}).`
            }
            n={tactics.n}
            unit="list uses"
            method={
              <>
                Pick rate is the share of confirmed lists that chose a card. Scored shows how often a
                picked card scored, where the game names its tactics. Game tactic VP is a
                player&apos;s total for both cards in a game.
              </>
            }
            adminNote={
              <>
                Picks come from High-confidence lists, and players can change a card on the day.{" "}
                {tactics.excluded} list uses are left out. Which tactics scored is named for only{" "}
                {gameCount(tactics.namedGames)}, and some round splits may be inferred from partly
                hidden screenshots.
              </>
            }
          >
            <ValueBars
              rows={tactics.rows.map((row) => ({
                key: row.tactic,
                value: row.pickRate,
                max: 1,
                display: `${row.picks} (${formatPercent(row.pickRate)})`,
                n: tactics.n,
              }))}
            />
            <Split title="Scoring rate and VP">
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tactics" data-testid="tactics-table">
                <table className="w-full text-xs">
                  <thead className="border-b border-line-strong">
                    <tr>
                      <th scope="col" className={stickyHead}>Tactic</th>
                      <th scope="col" className={th}>Scored</th>
                      <th scope="col" className={th}>VP per pick</th>
                      <th scope="col" className={th}>Game tactic VP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tactics.rows.map((row) => (
                      <tr key={row.tactic} className="border-b border-line">
                        <th scope="row" className={stickyCell}>{row.tactic}</th>
                        <td className={td}>
                          {row.scoringRate === null ? (
                            "Not recorded"
                          ) : (
                            <>
                              {row.namedScored} of {row.namedPicks}{" "}
                              <SampleSize n={row.namedPicks} compact />
                            </>
                          )}
                        </td>
                        <td className={td}>{row.vpPerPick === null ? "–" : formatAverage(row.vpPerPick)}</td>
                        <td className={td}>
                          {formatAverage(row.averageGameTacticVp)}{" "}
                          <SampleSize n={row.gameVpN} compact />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-1 text-xs text-muted">
                Each level of a tactic is worth {VP_PER_TACTIC} VP. A card has {TACTIC_LEVELS} levels,
                scored in order and at most one a round.
              </p>
            </Split>
            <Split title="Common pairs">
              <ValueBars
                rows={tactics.pairs.slice(0, 8).map((pair) => ({
                  key: pair.pair,
                  value: pair.share,
                  max: 1,
                  display: `${pair.count} (${formatPercent(pair.share)})`,
                  n: tactics.n,
                }))}
              />
            </Split>
          </InsightCard>
        )}

        {tacticLevels && (
          <InsightCard
            admin={admin}
            id="tactic-levels"
            title="Tactic levels"
            headline={
              tacticLevels.averageLevels !== null && busiestTacticRound
                ? `Players scored ${formatAverage(tacticLevels.averageLevels)} of ${TACTIC_LEVELS * 2} tactic levels a game, most often in round ${busiestTacticRound.round}.`
                : `Tactic levels are named for ${gameCount(tacticLevels.named?.games ?? 0)}.`
            }
            n={tacticLevels.splitGames}
            method={
              <>
                Each battle tactic card has {TACTIC_LEVELS} levels worth {VP_PER_TACTIC} VP each. Levels are
                scored in order, and a card can score only one level a round, so a round is worth at most{" "}
                {VP_PER_TACTIC * 2} tactic VP and a game at most {VP_PER_TACTIC * TACTIC_LEVELS * 2}. Levels
                per round come from each round&apos;s tactic VP divided by {VP_PER_TACTIC}. Where a game names
                which card scored, a card&apos;s first round is level 1, its second level 2 and its third level 3.
              </>
            }
            adminNote={
              <>
                Uses the {gameCount(tacticLevels.splitGames)} with an objective and tactic split. Which card
                scored is named for {gameCount(tacticLevels.named?.games ?? 0)}.
              </>
            }
          >
            {tacticLevels.rounds.length > 0 && (
              <>
                <Split title="Levels scored by round">
                  <ValueBars
                    rows={tacticLevels.rounds.map((row) => ({
                      key: `Round ${row.round}`,
                      value: row.average,
                      max: 2,
                      display: `${formatAverage(row.average)} a player`,
                    }))}
                  />
                  <p className="mt-1 text-xs text-muted" data-testid="both-tactics">
                    Both tactics scored in the same round:{" "}
                    {tacticLevels.rounds.map((row) => `round ${row.round} ${row.both}`).join(", ")}{" "}
                    (out of {tacticLevels.playerGames} player-games).
                  </p>
                </Split>
                <Split title="Levels a game">
                  <ValueBars
                    rows={tacticLevels.levelCounts.map((row) => ({
                      key: `${row.levels} of ${TACTIC_LEVELS * 2}`,
                      value: row.count,
                      max: Math.max(1, ...tacticLevels.levelCounts.map((item) => item.count)),
                      display: `${row.count} ${row.count === 1 ? "time" : "times"}`,
                    }))}
                  />
                </Split>
              </>
            )}
            {tacticLevels.named && tacticLevels.named.levels.length > 0 && (
              <Split title="How far cards got">
                <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tactic levels reached" data-testid="tactic-levels-table">
                  <table className="w-full text-xs">
                    <thead className="border-b border-line-strong">
                      <tr>
                        <th scope="col" className={stickyHead}>Level</th>
                        <th scope="col" className={th}>Cards reaching it</th>
                        <th scope="col" className={th}>Average round</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tacticLevels.named.levels.map((row) => (
                        <tr key={row.level} className="border-b border-line">
                          <th scope="row" className={stickyCell}>Level {row.level}</th>
                          <td className={td}>{row.reached} of {tacticLevels.named!.cards}</td>
                          <td className={td}>{formatAverage(row.averageRound)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-1 text-xs text-muted">
                  Counts each card that scored at least once, one per player per game, in{" "}
                  {gameCount(tacticLevels.named.games)} that name which card scored.
                </p>
              </Split>
            )}
          </InsightCard>
        )}

        {isStandard && (
          <InsightCard
            admin={admin}
            id="objectives"

            title="Objectives versus tactics"
            headline={
              objectives.decisive === 0
                ? "No decisive games with an objective and tactic split."
                : `${objectives.decidedByTactics.length} of ${objectives.decisive} winners didn't lead on objectives and needed their tactics to win.`
            }
            n={objectives.n}
            method={
              <>
                Uses the {gameCount(objectives.n)} that split each player&apos;s score into objectives
                and battle tactics. A game counts as decided by tactics when the winner didn&apos;t
                lead on objectives alone.
              </>
            }
            adminNote={
              <>
                {roundGames.length > objectives.n
                  ? <>Leaves out {gameCount(roundGames.length - objectives.n)} with round totals only. </>
                  : ""}
                This ignores how objectives and tactics affect each other during play.
              </>
            }
          >
            <p className="flex flex-wrap gap-x-3 text-xs">
              <span className="inline-flex items-center gap-1"><span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: "var(--chart-objectives)" }} />Objectives</span>
              <span className="inline-flex items-center gap-1"><span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: "var(--chart-tactics)" }} />Battle tactics</span>
            </p>
            <ul className="space-y-2" data-testid="player-scoring">
              {objectives.players.map((player) => {
                const total = player.averageObjectives + player.averageTactics;
                return (
                  <li key={player.player} className="text-xs">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <span className="font-medium">{player.player}</span>
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        {formatAverage(player.averageObjectives)} obj + {formatAverage(player.averageTactics)} tac
                        <span className="text-muted">({formatPercent(player.tacticsShare)} tactics)</span>
                        <SampleSize n={player.n} compact />
                      </span>
                    </div>
                    <div className="mt-0.5 flex h-2 gap-0.5" style={{ width: `${(total / maxObjective) * 100}%` }}>
                      <span className="block rounded-sm" style={{ width: `${(player.averageObjectives / total) * 100}%`, background: "var(--chart-objectives)" }} />
                      <span className="block rounded-sm" style={{ width: `${(player.averageTactics / total) * 100}%`, background: "var(--chart-tactics)" }} />
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="text-xs" data-testid="close-games">
              In close games (decided by {CLOSE_MARGIN} VP or fewer) <SampleSize n={objectives.closeGames} compact />: tactics
              decided {objectives.closeDecidedByTactics} of {objectives.closeDecisive} with a winner,
              and {objectives.closeTied} ended tied.
            </p>
            {objectives.decidedByTactics.length > 0 && (
              <Split title="Games decided by tactics">
                <ul className="space-y-1 text-xs">
                  {objectives.decidedByTactics.map((game) => (
                    <li key={game.gameId}>
                      <Link href={gamePath(filters.game, `/games/${game.gameId}`)} className="font-medium underline underline-offset-2">
                        {game.label}
                      </Link>
                      : {game.winner} won by {game.margin}.{" "}
                      {game.objectiveLeader ? `${game.objectiveLeader} led on objectives.` : "Objectives were level."}
                    </li>
                  ))}
                </ul>
              </Split>
            )}
          </InsightCard>
        )}

        {isStandard && (
          <InsightCard
            admin={admin}
            id="points"
            title="Points level effect"
            headline={
              topLevel
                ? `Players averaged the most VP at ${topLevel.level} points: ${formatAverage(topLevel.averageScore)} per player from ${gameCount(topLevel.n)}.`
                : "No games in this view have a points level."
            }
            n={levels.reduce((sum, row) => sum + row.n, 0)}
            method={
              <>
                Average VP is per player. Combined is both players&apos; scores added together, margin
                is the gap between them, and first won is how often the first player won.
              </>
            }
            adminNote={
              <>
                {levels.length > 1
                  ? "The league moved up in points over time, so level is mixed up with experience, handbook and army changes."
                  : "Only one points level is in this view, so levels can't be compared."}
              </>
            }
          >
            <ValueBars
              rows={levels.map((row) => ({
                key: `${row.level} points`,
                value: row.averageScore ?? 0,
                max: topLevelScore,
                display: `${formatAverage(row.averageScore)} VP per player`,
                n: row.n,
              }))}
            />
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Points levels" data-testid="points-table">
              <table className="w-full text-xs">
                <thead className="border-b border-line-strong">
                  <tr>
                    <th scope="col" className={stickyHead}>Points</th>
                    <th scope="col" className={th}>Games</th>
                    <th scope="col" className={th}>Combined</th>
                    <th scope="col" className={th}>Margin</th>
                    <th scope="col" className={th}>First won</th>
                  </tr>
                </thead>
                <tbody>
                  {levels.map((row) => (
                    <tr key={row.level} className="border-b border-line">
                      <th scope="row" className={stickyCell}>{row.level}</th>
                      <td className={td}><SampleSize n={row.n} compact /></td>
                      <td className={td}>{formatAverage(row.averageCombined)}</td>
                      <td className={td}>{formatAverage(row.averageMargin)}</td>
                      <td className={td}>{formatPercent(row.first.winRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Split title="Player win rates by level">
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Points by player">
                <table className="w-full text-xs">
                  <thead className="border-b border-line-strong">
                    <tr>
                      <th scope="col" className={stickyHead}>Player</th>
                      {levels.map((row) => (
                        <th key={row.level} scope="col" className={th}>{row.level}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {levelPlayers.map((player) => (
                      <tr key={player} className="border-b border-line">
                        <th scope="row" className={stickyCell}>{player}</th>
                        {levels.map((row) => {
                          const record = row.players.find((item) => item.key === player)?.tally;
                          return (
                            <td key={row.level} className={td}>
                              {record ? (
                                <>
                                  {formatPercent(record.winRate)}
                                  <span className="block"><SampleSize n={record.n} compact /></span>
                                </>
                              ) : (
                                "–"
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Split>
          </InsightCard>
        )}

        {isStandard && (
          <InsightCard
            admin={admin}
            id="rules-source"
            title="Index vs battletome lists"
            headline={`Index lists won ${rules.index.wins} of ${rules.index.n} and battletome lists won ${rules.battletome.wins} of ${rules.battletome.n}.`}
            n={rules.index.n + rules.battletome.n}
            unit="list uses"
            method={
              <>
                A list counts as battletome if the game was on or after that faction&apos;s battletome
                release, and index if it was before. Head to head covers games with one of each.
              </>
            }
            adminNote={
              <>This covers standard games with a matched or possible list.</>
            }
          >
            <div className="grid grid-cols-2 gap-2">
              <GroupStats title="Index" group={rules.index} />
              <GroupStats title="Battletome" group={rules.battletome} />
            </div>
            <p className="text-sm" data-testid="head-to-head">
              <strong>Head to head</strong> <SampleSize n={rules.headToHead.n} compact />: index lists won{" "}
              {rules.headToHead.indexWins}, tied {rules.headToHead.ties} and lost{" "}
              {rules.headToHead.indexLosses} against battletome lists.
            </p>
            {admin && rules.caveats.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="caveats">
                {rules.caveats.map((caveat) => (
                  <li key={caveat}>{caveat}</li>
                ))}
              </ul>
            )}
          </InsightCard>
        )}
      </div>

      {isStandard && (
        <>
          <section className="space-y-2">
            <h2 className="section-title">Battleplans</h2>
            <p className="text-xs text-muted" data-testid="plan-usage-note">
              From <SampleSize n={planUsage.n} />. Every game has one winner, so win rate here is how often the first player won.
              {admin && ` Uses High-confidence plans only. ${planUsage.excluded} with an uncertain or unknown plan are not counted, and ${planUsage.inferredFirst} counted games have an inferred first player.`}
            </p>
            <UsageTable heading="Battleplan" recordHeading="First player W-L-T" rows={planUsage.rows} testId="plan-usage" />
          </section>

          <section className="space-y-2">
            <h2 className="section-title">Battle tactic cards</h2>
            <p className="text-xs text-muted" data-testid="card-usage-note">
              From {cardUsage.n} {cardUsage.n === 1 ? "army" : "armies"}.{" "}
              {admin && `Uses High-confidence lists with two recorded cards. ${cardUsage.excluded} others are not counted. `}
              {cardUsage.mirrorGames > 0 && `Win rates leave out ${cardUsage.mirrorGames} cases where both players took the same card.`}
            </p>
            <UsageTable heading="Card" recordHeading="W-L-T" rows={cardUsage.rows} testId="card-usage" />
          </section>
        </>
      )}

      <nav aria-label="More" className="space-y-2 border-t border-line pt-4" data-testid="more-links">
        <h2 className="section-title">More</h2>
        <ul className="flex flex-wrap gap-2 text-sm">
          {(isStandard
            ? [
                ["/season", "Season recap"],
                ["/wrapped", "Season Wrapped"],
                ["/armies", "Army analysis"],
                ["/plan-roller", "Plan roller"],
                ["/next-matchup", "Next matchup"],
              ]
            : [["/next-matchup", "Next matchup"]]
          ).map(([href, label]) => (
            <li key={href}>
              <Link href={gamePath(game, href)} className="inline-block rounded-control border border-line-strong px-3 py-1.5 hover:text-ember-soft">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {!isStandard && (
        <p className="text-sm text-muted" data-testid="spearhead-note">
          Spearhead games have no round scores, lists, battleplans or points levels, so the round, list
          and plan insights don&apos;t apply.
        </p>
      )}
    </main>
  );
}
