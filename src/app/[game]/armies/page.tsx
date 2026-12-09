import { requireAos, type GameParams } from "@/lib/game-route";
import { gamePath } from "@/lib/game-scope";
import { AdminView } from "@/components/admin-view";
import { isAdmin } from "@/lib/session";
import type { Metadata } from "next";
import Link from "next/link";
import { ChoiceBars } from "@/components/armies/choice-bars";
import { PointsScopeControl } from "@/components/points-scope-control";
import { CooccurrenceMap } from "@/components/armies/cooccurrence-map";
import { PointsBars } from "@/components/armies/points-bars";
import { UnitHeatMap } from "@/components/armies/unit-heat-map";
import { RecordTable } from "@/components/record-table";
import { SampleSize } from "@/components/sample-size";
import { UnitDataAttribution } from "@/components/units/unit-data-attribution";
import { UnitLabel } from "@/components/units/unit-label";
import {
  choiceChart,
  dropRecord,
  dropsOf,
  enhancementsOf,
  formationOf,
  heroKeys,
  listsForPoints,
  numberSummary,
  pointsBreakdown,
  tacticsPairOf,
  unitCooccurrence,
  unitFrequency,
  unitWinRates,
} from "@/lib/armies/analysis";
import { factionColour } from "@/lib/design/factions";
import { formatAverage, formatPercent } from "@/lib/format";
import { unitCardProps } from "@/lib/unit-data/card-props";
import { statsGames } from "@/lib/stats/scope";
import { loadStatsPage } from "@/lib/stats-page";
import { publicData } from "@/lib/public-data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Armies" };

const SECTIONS = [
  ["frequency", "Units"],
  ["pairs", "Pairs"],
  ["choices", "Choices"],
  ["points", "Points"],
  ["win-rates", "Win rates"],
];

export default async function ArmiesPage({
  params,
  searchParams,
}: {
  params: GameParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await requireAos(params);
  const admin = await isAdmin();
  const query = await searchParams;
  const rawFaction = query.faction;
  const requested = Array.isArray(rawFaction) ? rawFaction[0] : rawFaction;
  const [everyList, stats, unitIndex] = await Promise.all([
    publicData.armyLists(game),
    loadStatsPage(game, query),
    publicData.unitIndex(),
  ]);
  const { games } = stats;
  const { points, pointsInUrl } = stats.filters;
  // Lists count when they were played in a game inside the points scope.
  const allLists = listsForPoints(points, everyList);
  const scopeControl = (
    <PointsScopeControl
      game={game}
      path="/armies"
      params={query}
      points={points}
      fullPointsGames={statsGames(game, points, games).length}
    />
  );

  const counts = new Map<string, number>();
  for (const list of allLists) {
    counts.set(list.faction, (counts.get(list.faction) ?? 0) + 1);
  }
  const factions = [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  const faction = counts.has(requested ?? "") ? requested! : factions[0]?.[0];

  if (!faction) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="page-title">Armies</h1>
        <div className="mt-2">{scopeControl}</div>
        <p className="mt-2 text-sm text-muted">
          {everyList.length === 0 ? "No lists have been imported." : "No lists were played at this points level."}
        </p>
      </main>
    );
  }

  const lists = allLists.filter((list) => list.faction === faction);
  const frequency = unitFrequency(points, lists);
  const pairs = unitCooccurrence(points, lists);
  // Hero detection is about unit types, not results, so it learns from every list.
  const heroes = heroKeys(everyList);
  const winRates = unitWinRates(game, points, lists, games);
  // Drops are compared across every faction, so the record has enough games to say something.
  const drops = dropRecord(game, points, everyList, games);
  const wounds = numberSummary(points, lists, (list) => list.wounds);
  const choices = (valuesOf: Parameters<typeof choiceChart>[2]) => choiceChart(points, lists, valuesOf);
  const factionHref = (name: string) =>
    gamePath(game, `/armies?faction=${encodeURIComponent(name)}${pointsInUrl ? `&points=${points}` : ""}`);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div className="space-y-3">
        <h1 className="page-title">Armies</h1>
        {scopeControl}
        <nav aria-label="Faction" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {factions.map(([name, count]) => (
            <Link
              key={name}
              href={factionHref(name)}
              aria-current={name === faction ? "true" : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-control border px-3 py-1.5 text-sm whitespace-nowrap ${
                name === faction
                  ? "border-ember bg-raised-2 font-semibold"
                  : "border-line-strong bg-surface text-muted hover:text-foreground"
              }`}
            >
              <span aria-hidden="true" className="inline-block size-2 rotate-45 rounded-[1px]" style={{ background: factionColour(name) }} />
              {name} ({count})
            </Link>
          ))}
        </nav>
        <p className="flex flex-wrap items-center gap-2 text-sm" data-testid="army-scope">
          <Link
            href={gamePath(game, `/factions/${encodeURIComponent(faction)}${pointsInUrl ? `?points=${points}` : ""}`)}
            className="font-semibold underline underline-offset-2"
          >
            {faction}
          </Link>
          <SampleSize n={lists.length} unit="list" />
        </p>
        <nav aria-label="On this page" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="underline underline-offset-2">
              {label}
            </a>
          ))}
        </nav>
      </div>

      <section id="frequency" className="scroll-mt-4 space-y-2">
        <h2 className="section-title">Unit frequency</h2>
        <UnitHeatMap lists={lists} rows={frequency} unitIndex={unitIndex} faction={faction} />
      </section>

      <section id="pairs" className="scroll-mt-4 space-y-3">
        <h2 className="section-title">Units taken together</h2>
        <CooccurrenceMap
          labels={pairs.labels}
          counts={pairs.counts}
          n={pairs.n}
          cards={pairs.labels.map((label) => unitCardProps(unitIndex, label, { faction }))}
        />
        <div>
          <h3 className="text-sm font-semibold">10 most common pairs</h3>
          {pairs.pairs.length === 0 ? (
            <p className="text-sm text-muted">No pairs to show.</p>
          ) : (
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm" data-testid="top-pairs">
              {pairs.pairs.slice(0, 10).map((pair) => (
                <li key={`${pair.a}-${pair.b}`}>
                  <span className="break-words">
                    <UnitLabel name={pair.a} index={unitIndex} faction={faction} />
                    {" + "}
                    <UnitLabel name={pair.b} index={unitIndex} faction={faction} />
                  </span>{" "}
                  <span className="whitespace-nowrap text-muted">
                    {pair.count} of {pairs.n} ({formatPercent(pair.share)})
                  </span>
                </li>
              ))}
            </ol>
          )}
          {pairs.pairs.length > 10 && (
            <p className="mt-1 text-xs text-muted">
              Ties are in alphabetical order, so other pairs may have the same count.
            </p>
          )}
        </div>
      </section>

      <section id="choices" className="scroll-mt-4 space-y-2">
        <h2 className="section-title">Choices</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <ChoiceBars title="Enhancements" testId="choice-enhancements" chart={choices(enhancementsOf)} />
          <ChoiceBars title="Formations and Armies of Renown" testId="choice-formations" chart={choices(formationOf)} />
          <ChoiceBars title="Spell lores" chart={choices((list) => [list.spellLore])} />
          <ChoiceBars title="Prayer lores" chart={choices((list) => [list.prayerLore])} />
          <ChoiceBars title="Manifestation lores" chart={choices((list) => [list.manifestationLore])} />
          <ChoiceBars title="Faction terrain" chart={choices((list) => [list.factionTerrain])} />
          <ChoiceBars title="Tactics pairs" testId="choice-tactics" chart={choices(tacticsPairOf)} />
          <ChoiceBars title="Drops" chart={choices((list) => { const drops = dropsOf(list); return [drops === null ? null : String(drops)]; })} />
          <div className="plate p-3" data-testid="wounds">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <h3 className="text-sm font-semibold">Wounds</h3>
              <SampleSize n={wounds.n} unit="list" />
            </div>
            {wounds.n === 0 ? (
              <p className="mt-1 text-sm text-muted">None recorded.</p>
            ) : (
              <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div><dt className="text-xs text-muted">Lowest</dt><dd className="text-lg font-bold">{wounds.min}</dd></div>
                <div><dt className="text-xs text-muted">Average</dt><dd className="text-lg font-bold">{formatAverage(wounds.average)}</dd></div>
                <div><dt className="text-xs text-muted">Highest</dt><dd className="text-lg font-bold">{wounds.max}</dd></div>
              </dl>
            )}
            {wounds.missing > 0 && (
              <p className="mt-2 text-xs text-muted">
                {wounds.missing} {wounds.missing === 1 ? "list doesn't" : "lists don't"} record wounds.
              </p>
            )}
          </div>
        </div>
      </section>

      <section id="points" className="scroll-mt-4 space-y-2">
        <h2 className="section-title">Points breakdown</h2>
        <PointsBars
          items={lists.map((list) => ({ list, points: pointsBreakdown(list, heroes) }))}
        />
      </section>

      <section id="win-rates" className="scroll-mt-4 space-y-2">
        <h2 className="section-title">Unit win rate when included</h2>
        <p className="text-xs text-muted" data-testid="win-rate-note">
          From {winRates.gamesUsed} games.
          {admin && ` High-confidence list matches only. ${winRates.gamesExcluded} with a lower-confidence match are not counted.`}
        </p>
        <AdminView show={admin} />
        <RecordTable
          heading="Unit"
          testId="unit-win-rates"
          rows={winRates.rows.map((row) => ({
            key: row.key,
            label: row.name,
            labelNode: <UnitLabel name={row.name} index={unitIndex} faction={faction} />,
            tally: row.tally,
          }))}
        />
      </section>

      <section id="drops" className="scroll-mt-4 space-y-2">
        <h2 className="section-title">Results by drops, all factions</h2>
        <p className="text-xs text-muted" data-testid="drops-note">
          A drop is one deployment: each regiment, each auxiliary unit and each Regiment of Renown.
          Lists that state their drops use that number. From {drops.gamesUsed} list uses.
          {admin && ` High-confidence list matches only. ${drops.gamesExcluded} with a lower-confidence match or unknown drops are not counted.`}
        </p>
        <RecordTable
          heading="Drops"
          testId="drop-record"
          rows={drops.rows.map((row) => ({
            key: String(row.drops),
            label: `${row.drops} ${row.drops === 1 ? "drop" : "drops"}`,
            tally: row.tally,
          }))}
        />
      </section>

      <UnitDataAttribution index={unitIndex} />

    </main>
  );
}
