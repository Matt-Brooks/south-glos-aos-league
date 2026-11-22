import { requireAos, type GameParams } from "@/lib/game-route";
import { gamePath } from "@/lib/game-scope";
import type { Metadata } from "next";
import Link from "next/link";
import { ChoiceBars } from "@/components/armies/choice-bars";
import { CooccurrenceMap } from "@/components/armies/cooccurrence-map";
import { PointsBars } from "@/components/armies/points-bars";
import { UnitHeatMap } from "@/components/armies/unit-heat-map";
import { RecordTable } from "@/components/record-table";
import { SampleSize } from "@/components/sample-size";
import { UnitDataAttribution } from "@/components/units/unit-data-attribution";
import { UnitLabel } from "@/components/units/unit-label";
import { withDb } from "@/db";
import {
  choiceChart,
  enhancementsOf,
  formationOf,
  heroKeys,
  numberSummary,
  pointsBreakdown,
  tacticsPairOf,
  unitCooccurrence,
  unitFrequency,
  unitWinRates,
} from "@/lib/armies/analysis";
import { fetchArmyLists } from "@/lib/armies/data";
import { formatAverage, formatPercent } from "@/lib/format";
import { fetchGames } from "@/lib/games";
import { LOW_SAMPLE } from "@/lib/insights";
import { unitCardProps } from "@/lib/unit-data/card-props";
import { fetchUnitIndex } from "@/lib/unit-data/queries";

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
  searchParams: Promise<{ faction?: string | string[] }>;
}) {
  const game = await requireAos(params);
  const { faction: rawFaction } = await searchParams;
  const requested = Array.isArray(rawFaction) ? rawFaction[0] : rawFaction;
  const [allLists, games, unitIndex] = await withDb((db) =>
    Promise.all([fetchArmyLists(db, game), fetchGames(db, game), fetchUnitIndex(db)]),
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
      <main className="mx-auto max-w-5xl px-4 py-6">
        <h1 className="text-2xl font-bold">Armies</h1>
        <p className="mt-2 text-sm text-foreground/70">No lists have been imported.</p>
      </main>
    );
  }

  const lists = allLists.filter((list) => list.faction === faction);
  const frequency = unitFrequency(lists);
  const pairs = unitCooccurrence(lists);
  const heroes = heroKeys(allLists);
  const winRates = unitWinRates(game, lists, games);
  const wounds = numberSummary(lists, (list) => list.wounds);
  const lowSampleUnits = winRates.rows.filter((row) => row.tally.n < LOW_SAMPLE).length;
  const factionHref = (name: string) => gamePath(game, `/armies?faction=${encodeURIComponent(name)}`);

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <div className="space-y-3">
        <h1 className="text-2xl font-bold">Armies</h1>
        <nav aria-label="Faction" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {factions.map(([name, count]) => (
            <Link
              key={name}
              href={factionHref(name)}
              aria-current={name === faction ? "true" : undefined}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap ${
                name === faction
                  ? "border-foreground bg-foreground text-background"
                  : "border-black/20 dark:border-white/25"
              }`}
            >
              {name} ({count})
            </Link>
          ))}
        </nav>
        <p className="flex flex-wrap items-center gap-2 text-sm" data-testid="army-scope">
          <Link
            href={gamePath(game, `/factions/${encodeURIComponent(faction)}`)}
            className="font-semibold underline underline-offset-2"
          >
            {faction}
          </Link>
          <span className="text-foreground/70">
            {lists.length} {lists.length === 1 ? "list" : "lists"}
          </span>
          <SampleSize n={lists.length} />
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
        <h2 className="text-lg font-semibold">Unit frequency</h2>
        <UnitHeatMap lists={lists} rows={frequency} unitIndex={unitIndex} faction={faction} />
      </section>

      <section id="pairs" className="scroll-mt-4 space-y-3">
        <h2 className="text-lg font-semibold">Units taken together</h2>
        <CooccurrenceMap
          labels={pairs.labels}
          counts={pairs.counts}
          n={pairs.n}
          cards={pairs.labels.map((label) => unitCardProps(unitIndex, label, { faction }))}
        />
        <div>
          <h3 className="text-sm font-semibold">Top 10 pairs</h3>
          {pairs.pairs.length === 0 ? (
            <p className="text-sm text-foreground/70">No pairs to show.</p>
          ) : (
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm" data-testid="top-pairs">
              {pairs.pairs.slice(0, 10).map((pair) => (
                <li key={`${pair.a}-${pair.b}`}>
                  <span className="break-words">
                    <UnitLabel name={pair.a} index={unitIndex} faction={faction} />
                    {" + "}
                    <UnitLabel name={pair.b} index={unitIndex} faction={faction} />
                  </span>{" "}
                  <span className="whitespace-nowrap text-foreground/70">
                    {pair.count} of {pairs.n} ({formatPercent(pair.share)})
                  </span>
                </li>
              ))}
            </ol>
          )}
          {pairs.pairs.length > 10 && (
            <p className="mt-1 text-xs text-foreground/70">
              Ties are in alphabetical order, so other pairs may have the same count.
            </p>
          )}
        </div>
      </section>

      <section id="choices" className="scroll-mt-4 space-y-2">
        <h2 className="text-lg font-semibold">Choices</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <ChoiceBars title="Enhancements" testId="choice-enhancements" chart={choiceChart(lists, enhancementsOf)} />
          <ChoiceBars title="Formations and Armies of Renown" testId="choice-formations" chart={choiceChart(lists, formationOf)} />
          <ChoiceBars title="Spell lores" chart={choiceChart(lists, (list) => [list.spellLore])} />
          <ChoiceBars title="Prayer lores" chart={choiceChart(lists, (list) => [list.prayerLore])} />
          <ChoiceBars title="Manifestation lores" chart={choiceChart(lists, (list) => [list.manifestationLore])} />
          <ChoiceBars title="Faction terrain" chart={choiceChart(lists, (list) => [list.factionTerrain])} />
          <ChoiceBars title="Tactics pairs" testId="choice-tactics" chart={choiceChart(lists, tacticsPairOf)} />
          <ChoiceBars title="Drops" chart={choiceChart(lists, (list) => [list.drops === null ? null : String(list.drops)])} />
          <div className="rounded-lg border border-black/10 p-3 dark:border-white/15" data-testid="wounds">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <h3 className="text-sm font-semibold">Wounds</h3>
              <SampleSize n={wounds.n} />
            </div>
            {wounds.n === 0 ? (
              <p className="mt-1 text-sm text-foreground/70">None recorded.</p>
            ) : (
              <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div><dt className="text-xs text-foreground/70">Lowest</dt><dd className="text-lg font-bold">{wounds.min}</dd></div>
                <div><dt className="text-xs text-foreground/70">Average</dt><dd className="text-lg font-bold">{formatAverage(wounds.average)}</dd></div>
                <div><dt className="text-xs text-foreground/70">Highest</dt><dd className="text-lg font-bold">{wounds.max}</dd></div>
              </dl>
            )}
            {wounds.missing > 0 && (
              <p className="mt-2 text-xs text-foreground/70">
                {wounds.missing} {wounds.missing === 1 ? "list doesn't" : "lists don't"} record wounds.
              </p>
            )}
          </div>
        </div>
      </section>

      <section id="points" className="scroll-mt-4 space-y-2">
        <h2 className="text-lg font-semibold">Points breakdown</h2>
        <PointsBars
          items={lists.map((list) => ({ list, points: pointsBreakdown(list, heroes) }))}
        />
      </section>

      <section id="win-rates" className="scroll-mt-4 space-y-2">
        <h2 className="text-lg font-semibold">Unit win rate when included</h2>
        <p className="text-xs text-foreground/70" data-testid="win-rate-note">
          From {winRates.gamesUsed} games with a High-confidence list match.
          {winRates.gamesExcluded > 0 &&
            ` ${winRates.gamesExcluded} with a lower-confidence match are not counted.`}{" "}
          This shows results when a unit was taken, not that the unit caused them.
        </p>
        {lowSampleUnits > 0 && (
          <p role="note" className="rounded bg-yellow-100 px-2 py-1.5 text-xs font-medium text-yellow-900 dark:bg-yellow-900/50 dark:text-yellow-100" data-testid="low-sample-banner">
            <span aria-hidden="true">⚠ </span>
            Low sample: {lowSampleUnits} of {winRates.rows.length} units have fewer than {LOW_SAMPLE} games.
            Treat those win rates as anecdotes.
          </p>
        )}
        <RecordTable
          heading="Unit"
          testId="unit-win-rates"
          fullSampleWarning
          rows={winRates.rows.map((row) => ({
            key: row.key,
            label: row.name,
            labelNode: <UnitLabel name={row.name} index={unitIndex} faction={faction} />,
            tally: row.tally,
          }))}
        />
      </section>

      <UnitDataAttribution index={unitIndex} />
    </main>
  );
}
