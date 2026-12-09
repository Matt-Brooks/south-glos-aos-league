import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { LinkPending } from "@/components/link-pending";
import { FactionName } from "@/components/ui/badge";
import { FirstAppearanceBadge } from "@/components/units/first-appearance-badge";
import { publicData } from "@/lib/public-data";
import { listMatchesQuery, listSearchText } from "@/lib/armies/search";
import { dropsOf } from "@/lib/armies/drops";
import { formatDate } from "@/lib/format";
import { requireAos, type GameParams } from "@/lib/game-route";
import { gamePath } from "@/lib/game-scope";
import { gameTitle } from "@/lib/games";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Lists" };

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? "";

const control = "w-full rounded-control border border-line-strong bg-surface px-2 py-1.5 text-sm";

/** Every list played in a confirmed game, with its units. Like the games browser, it shows every points level. */
export default async function ListsPage({
  params,
  searchParams,
}: {
  params: GameParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await requireAos(params);
  const query = await searchParams;
  const q = one(query.q);
  const faction = one(query.faction);
  const player = one(query.player);

  const [lists, games, cards] = await Promise.all([
    publicData.armyLists(game),
    publicData.games(game),
    publicData.listCardNames(game),
  ]);
  const firstSeen = await publicData.firstSeen(lists.map((list) => list.id));

  const gamesOf = (listId: number) =>
    games
      .filter((item) => item.seats.some((seat) => seat.listId === listId))
      .sort((a, b) => b.playedOn.localeCompare(a.playedOn) || b.id - a.id);
  const shown = lists
    .filter((list) => !faction || list.faction === faction)
    .filter((list) => !player || list.player === player)
    .filter((list) => listMatchesQuery(listSearchText(list, cards.get(list.id) ?? []), q))
    .map((list) => ({ list, played: gamesOf(list.id) }))
    .sort((a, b) => (b.played[0]?.playedOn ?? "").localeCompare(a.played[0]?.playedOn ?? "") || b.list.id - a.list.id);

  const factions = [...new Set(lists.map((list) => list.faction))].sort();
  const players = [...new Set(lists.flatMap((list) => (list.player ? [list.player] : [])))].sort();
  const filtered = Boolean(q || faction || player);

  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-6">
      <h1 className="page-title">Lists</h1>

      <form method="get" className="plate grid gap-3 p-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Search</span>
          <input type="search" name="q" defaultValue={q} placeholder="Unit, enhancement, lore or card" className={control} />
        </label>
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
        <button type="submit" className="min-h-9 rounded-control bg-ember px-4 text-sm font-medium text-on-ember">
          Show lists
        </button>
      </form>

      <p className="text-sm text-muted" data-testid="list-count">
        Showing {shown.length} of {lists.length} lists
        {filtered && (
          <>
            {" · "}
            <Link href={gamePath(game, "/lists")} className="underline underline-offset-2">
              Clear filters
              <LinkPending />
            </Link>
          </>
        )}
      </p>

      {shown.length === 0 ? (
        <EmptyState title="No lists match">Try a different search or clear the filters.</EmptyState>
      ) : (
        <ul className="grid items-start gap-3 lg:grid-cols-2" data-testid="lists">
          {shown.map(({ list, played }) => {
            // Each unit once, in list order, with how many were taken.
            const units = new Map<string, { name: string; copies: number; entryId: number | null }>();
            for (const unit of list.units) {
              if (unit.kind === "renown_regiment") continue;
              const current = units.get(unit.name) ?? { name: unit.name, copies: 0, entryId: null };
              current.copies++;
              if (current.entryId === null && firstSeen.has(unit.listUnitId)) current.entryId = unit.listUnitId;
              units.set(unit.name, current);
            }
            return (
              <li key={list.id} className="plate space-y-2 p-3" data-testid={`list-${list.id}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <Link href={gamePath(game, `/lists/${list.id}`)} className="font-semibold break-words underline underline-offset-2">
                    {list.name}
                  </Link>
                  <span className="font-display text-lg font-semibold tabular-nums">{list.points} pts</span>
                </div>
                <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
                  <span>{list.player ?? "Unknown player"}</span>
                  <FactionName faction={list.faction} />
                  {list.battleFormation && <span data-testid="battle-formation">{list.battleFormation}</span>}
                  {dropsOf(list) !== null && (
                    <span data-testid="list-drops">
                      {dropsOf(list)} {dropsOf(list) === 1 ? "drop" : "drops"}
                    </span>
                  )}

                </p>
                {played.length > 0 && (
                  <p className="text-xs text-muted">
                    Played in{" "}
                    {played.map((item, index) => (
                      <span key={item.id}>
                        {index > 0 && ", "}
                        <Link href={gamePath(game, `/games/${item.id}`)} className="underline underline-offset-2">
                          {gameTitle(item)}
                        </Link>{" "}
                        ({formatDate(item.playedOn)})
                      </span>
                    ))}
                  </p>
                )}
                <ul className="flex flex-wrap gap-x-1.5 gap-y-1 border-t border-line pt-2 text-sm" aria-label={`Units in ${list.name}`}>
                  {[...units.values()].map((unit, index) => (
                    <li key={unit.name} className="break-words">
                      {index > 0 && <span aria-hidden="true" className="mr-1.5 text-muted">·</span>}
                      {unit.copies > 1 && <span className="text-muted">{unit.copies}× </span>}
                      {unit.name}
                      {unit.entryId !== null && <FirstAppearanceBadge info={firstSeen.get(unit.entryId)!} />}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
