import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { LinkPending } from "@/components/link-pending";
import { PointsScopeControl } from "@/components/points-scope-control";
import { FactionName } from "@/components/ui/badge";
import { withDb } from "@/db";
import { fetchArmyLists } from "@/lib/armies/data";
import { formatDate } from "@/lib/format";
import { requireAos, type GameParams } from "@/lib/game-route";
import { gamePath } from "@/lib/game-scope";
import { fetchFirstSeen, fetchGames } from "@/lib/games";
import { fetchDefaultPointsScope } from "@/lib/site-settings";
import { parseStatsFilters, statsGames } from "@/lib/stats/scope";
import { groupVariants, unitCatalogue, type UnitRow } from "@/lib/units/catalogue";
import type { FirstSeenInfo } from "@/lib/units/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Units" };

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? "";

const control = "w-full rounded-control border border-line-strong bg-surface px-2 py-1.5 text-sm";
const th = "px-2 py-1.5 text-right font-semibold";
const td = "px-2 py-1.5 text-right tabular-nums";

function Row({ row, indent }: { row: UnitRow; indent?: boolean }) {
  return (
    <tr className="border-b border-line align-top" data-testid={`unit-${row.name}`}>
      <th scope="row" className={`px-2 py-1.5 text-left font-medium ${indent ? "pl-5" : ""}`}>
        <span className="break-words">{row.name}</span>
        <span className="block text-xs font-normal text-muted">
          <FactionName faction={row.faction} />
          {row.baseName && !indent && <span className="block">Variant of {row.baseName}</span>}
        </span>
      </th>
      <td className="px-2 py-1.5 text-left text-xs">
        {row.firstSeen ? <FirstSeen info={row.firstSeen} /> : <span className="text-muted">–</span>}
      </td>
      <td className={td}>{row.timesPlayed}</td>
      <td className={td}>{row.timesReinforced}</td>
      <td className="px-2 py-1.5 text-left text-xs">
        {row.players.map((p) => `${p.player} (${p.n})`).join(", ")}
      </td>
    </tr>
  );
}

function FirstSeen({ info }: { info: FirstSeenInfo }) {
  return (
    <>
      <Link href={gamePath("aos", `/games/${info.gameId}`)} className="underline underline-offset-2">
        {info.gameLabel}
      </Link>
      <span className="block text-muted">
        {info.player}, {formatDate(info.playedOn)}
      </span>
    </>
  );
}

export default async function UnitsPage({
  params,
  searchParams,
}: {
  params: GameParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await requireAos(params);
  const query = await searchParams;
  const faction = one(query.faction);
  const player = one(query.player);
  const grouped = one(query.group) === "1";
  const onlyOnce = one(query.seen) === "once";

  const [lists, games, defaultPoints] = await withDb((db) =>
    Promise.all([fetchArmyLists(db, game), fetchGames(db, game), fetchDefaultPointsScope(db)]),
  );
  const firstSeenByEntry = await withDb((db) => fetchFirstSeen(db, lists.map((list) => list.id)));
  const { points } = parseStatsFilters(game, query, defaultPoints);

  // A unit's first appearance, whichever list it was in.
  const unitOfEntry = new Map(lists.flatMap((list) => list.units.map((unit) => [unit.listUnitId, unit.unitId] as const)));
  const firstSeenByUnit = new Map<number, FirstSeenInfo>();
  for (const [entryId, info] of firstSeenByEntry) {
    const unitId = unitOfEntry.get(entryId);
    if (unitId != null && !firstSeenByUnit.has(unitId)) firstSeenByUnit.set(unitId, info);
  }

  const all = unitCatalogue(game, points, { games, lists, cardsByList: new Map() }, firstSeenByUnit);
  const rows = all
    .filter((row) => !faction || row.faction === faction)
    .filter((row) => !player || row.players.some((p) => p.player === player))
    .filter((row) => !onlyOnce || row.timesPlayed === 1);
  const factions = [...new Set(all.map((row) => row.faction))].sort();
  const players = [...new Set(all.flatMap((row) => row.players.map((p) => p.player)))].sort();
  const filtered = Boolean(faction || player || onlyOnce || grouped);
  const scopedGames = statsGames(game, points, games).length;

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <div className="space-y-3">
        <h1 className="page-title">Units</h1>
        <PointsScopeControl game={game} path="/units" params={query} points={points} fullPointsGames={scopedGames} />
        <p className="text-sm text-muted">
          Every unit taken in a confirmed game. Each loadout is its own unit. First appearance is the first confirmed game with
          that unit, at any points level.
        </p>
      </div>

      <form method="get" className="plate grid gap-3 p-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
        {query.points && <input type="hidden" name="points" value={one(query.points)} />}
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Faction</span>
          <select name="faction" defaultValue={faction} className={control}>
            <option value="">All factions</option>
            {factions.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Player</span>
          <select name="player" defaultValue={player} className={control}>
            <option value="">All players</option>
            {players.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input type="checkbox" name="group" value="1" defaultChecked={grouped} className="size-4 accent-ember" />
          Group variants
        </label>
        <button type="submit" className="min-h-9 rounded-control bg-ember px-4 text-sm font-medium text-on-ember">
          Show units
        </button>
      </form>

      <p className="text-sm text-muted" data-testid="unit-count">
        {rows.length} {rows.length === 1 ? "unit" : "units"}
        {onlyOnce && " taken in only one list"}
        {filtered && (
          <>
            {" · "}
            <Link href={gamePath(game, "/units")} className="underline underline-offset-2">
              Clear filters
              <LinkPending />
            </Link>
          </>
        )}
      </p>

      {rows.length === 0 ? (
        <EmptyState title="No units match">Try a different faction or player.</EmptyState>
      ) : (
        <div className="plate overflow-x-auto" tabIndex={0} role="region" aria-label="Units">
          <table className="w-full min-w-[40rem] text-sm" data-testid="units-table">
            <thead className="border-b border-line-strong text-xs">
              <tr>
                <th scope="col" className="px-2 py-1.5 text-left font-semibold">Unit</th>
                <th scope="col" className="px-2 py-1.5 text-left font-semibold">First appearance</th>
                <th scope="col" className={th}>Played</th>
                <th scope="col" className={th}>Reinforced</th>
                <th scope="col" className="px-2 py-1.5 text-left font-semibold">Played by</th>
              </tr>
            </thead>
            <tbody>
              {grouped
                ? groupVariants(rows).map((group) =>
                    group.variants.length === 1 ? (
                      <Row key={group.name} row={group.variants[0]} />
                    ) : (
                      [
                        <tr key={`${group.name}-head`} className="border-b border-line bg-raised" data-testid={`group-${group.name}`}>
                          <th scope="rowgroup" colSpan={5} className="px-2 py-1.5 text-left font-semibold">
                            {group.name} ({group.variants.length} variants)
                          </th>
                        </tr>,
                        ...group.variants.map((row) => <Row key={row.unitId} row={row} indent />),
                      ]
                    ),
                  )
                : rows.map((row) => <Row key={row.unitId} row={row} />)}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
