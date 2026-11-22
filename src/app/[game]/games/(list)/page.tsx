import { routeGame, type GameParams } from "@/lib/game-route";
import { gamePath, type LeagueGame } from "@/lib/game-scope";
import { AdminView } from "@/components/admin-view";
import { isAdmin } from "@/lib/session";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FirstPlayerMatch, ListMatch, PlanMatch } from "@/components/matches";
import { RulesBadge } from "@/components/rules-badge";
import { withDb } from "@/db";
import { formatDate } from "@/lib/format";
import {
  activeFilterCount,
  applyGameFilters,
  filterOptions,
  filtersToQuery,
  parseGameFilters,
  sortGames,
  sortHref,
  type GameFilters,
  type RawSearchParams,
  type SortKey,
} from "@/lib/game-filters";
import {
  fetchGames,
  fetchListSearchText,
  gameTitle,
  winnerLabel,
  type GameView,
} from "@/lib/games";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Games" };

const control =
  "w-full min-w-0 rounded border border-black/20 bg-background px-2 py-1.5 text-sm dark:border-white/25";

function SelectFilter({
  label,
  name,
  value,
  options,
  anyLabel = "Any",
}: {
  label: string;
  name: string;
  value: string | number | null;
  options: (string | number | { value: string; label: string })[];
  anyLabel?: string | null;
}) {
  return (
    <label className="block min-w-0 text-xs">
      <span className="mb-1 block text-foreground/70">{label}</span>
      <select name={name} defaultValue={value ?? ""} className={control}>
        {anyLabel !== null && <option value="">{anyLabel}</option>}
        {options.map((option) => {
          const item =
            typeof option === "object"
              ? option
              : { value: String(option), label: String(option) };
          return (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          );
        })}
      </select>
    </label>
  );
}

function SortHeading({
  game,
  filters,
  sort,
  label,
}: {
  game: LeagueGame;
  filters: GameFilters;
  sort: SortKey;
  label: string;
}) {
  const active = filters.sort === sort;
  return (
    <th
      scope="col"
      aria-sort={active ? (filters.dir === "asc" ? "ascending" : "descending") : "none"}
      className="p-2 text-left text-xs font-semibold"
    >
      <Link href={sortHref(game, filters, sort)} className="hover:underline">
        {label}
        {active && <span aria-hidden="true"> {filters.dir === "asc" ? "↑" : "↓"}</span>}
      </Link>
    </th>
  );
}

const cell = "block py-1 align-top lg:table-cell lg:p-2";

function GameRow({ scope, game, admin }: { scope: LeagueGame; game: GameView; admin: boolean }) {
  const winner = winnerLabel(game);
  return (
    <tr
      data-testid={`game-${game.gameNumber ?? game.id}`}
      className="mb-3 block rounded-lg border border-black/10 p-3 lg:mb-0 lg:table-row lg:rounded-none lg:border-x-0 lg:border-t-0 lg:p-0 dark:border-white/15"
    >
      <td className={`${cell} lg:whitespace-nowrap`}>
        <Link
          href={gamePath(scope, `/games/${game.id}`)}
          aria-label={`View ${gameTitle(game)}`}
          className="font-semibold underline underline-offset-2"
        >
          {gameTitle(game)}
        </Link>
        <span className="ml-2 text-sm text-foreground/70 lg:ml-0 lg:block">
          {formatDate(game.playedOn)}
        </span>
        {game.pointsLevel && (
          <span className="ml-2 text-sm text-foreground/70 lg:ml-0 lg:block">
            {game.pointsLevel} pts
          </span>
        )}
      </td>
      <td className={cell}>
        <div className="space-y-2">
          {game.seats.map((seat) => (
            <div key={seat.playerId} className="min-w-0">
              <p className="flex justify-between gap-2 text-sm">
                <span>
                  <span className={seat.isWinner ? "font-semibold" : ""}>{seat.player}</span>
                  {seat.isWinner && (
                    <span className="ml-1.5 text-xs text-emerald-700 dark:text-emerald-400">Won</span>
                  )}
                </span>
                <span className="font-mono font-semibold">{seat.score ?? "–"}</span>
              </p>
              <p className="text-xs text-foreground/70">
                {seat.faction ?? "Faction not recorded"}
              </p>
            </div>
          ))}
          {winner === "Tie" && <p className="text-xs font-medium">Tie</p>}
        </div>
      </td>
      {scope === "aos" && (
      <td className={cell}>
          <div className="space-y-2">
            {game.seats.map((seat) => (
              <div key={seat.playerId} className="min-w-0 space-y-1">
                <span className="text-xs text-foreground/70 lg:hidden">{seat.player}&apos;s list</span>
                <ListMatch seat={seat} admin={admin} />
                {seat.listId !== null && (
                  <RulesBadge
                    faction={seat.faction}
                    release={seat.release}
                    rulesSource={seat.rulesSource}
                    rulesSourceBasis={seat.rulesSourceBasis}
                  />
                )}
              </div>
            ))}
          </div>
      </td>
      )}
      {scope === "aos" && (
      <td className={cell}>
        <span className="text-xs text-foreground/70 lg:hidden">Battleplan</span>
        <PlanMatch game={game} admin={admin} />
      </td>
      )}
      <td className={cell}>
        <span className="text-xs text-foreground/70 lg:hidden">First player</span>
        <FirstPlayerMatch game={game} admin={admin} />
      </td>
    </tr>
  );
}

export default async function GamesPage({
  params,
  searchParams,
}: {
  params: GameParams;
  searchParams: Promise<RawSearchParams>;
}) {
  const game = await routeGame(params);
  const admin = await isAdmin();
  const isAos = game === "aos";
  const gamesPath = gamePath(game, "/games");
  const searchLabel = admin
    ? isAos ? "Search lists, units and notes" : "Search notes"
    : "Search lists and units";
  const raw = await searchParams;
  const filters = parseGameFilters(raw);
  const query = filtersToQuery(filters);

  // The form submits blank fields, so tidy them out of the shareable URL.
  if (Object.values(raw).some((value) => value === "")) {
    redirect(query ? `${gamesPath}?${query}` : gamesPath);
  }

  const [allGames, listText] = await withDb((db) =>
    Promise.all([
      fetchGames(db, game),
      filters.q ? fetchListSearchText(db, game) : Promise.resolve(new Map<number, string>()),
    ]),
  );
  const shown = sortGames(
    applyGameFilters(game, allGames, filters, listText, admin),
    filters.sort,
    filters.dir,
  );
  const options = filterOptions(game, allGames);
  const active = activeFilterCount(filters);

  return (
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-bold">Games</h1>
      <AdminView show={admin} />

      <Form key={query} action={gamesPath} className="space-y-3">
        {(isAos || admin) && (
        <div className="flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">{searchLabel}</span>
            <input
              type="search"
              name="q"
              defaultValue={filters.q}
              placeholder={searchLabel}
              className={control}
            />
          </label>
          <button
            type="submit"
            className="rounded bg-foreground px-3 py-1.5 text-sm font-medium text-background"
          >
            Search
          </button>
        </div>
        )}

        <details className="rounded-lg border border-black/10 p-3 dark:border-white/15">
          <summary className="cursor-pointer text-sm font-medium">
            Filters and sorting{active > 0 ? ` (${active} on)` : ""}
          </summary>
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            <SelectFilter label="Player" name="player" value={filters.player} options={options.players} />
            <SelectFilter label="Faction" name="faction" value={filters.faction} options={options.factions} />
            <SelectFilter label="Opponent" name="opponent" value={filters.opponent} options={options.players} />
            {isAos && (
              <>
                <SelectFilter label="Points level" name="points" value={filters.points} options={options.points} />
                <SelectFilter label="Handbook year" name="handbook" value={filters.handbook} options={options.handbooks} />
                <SelectFilter label="Battleplan" name="plan" value={filters.plan} options={options.plans} />
              </>
            )}
            <SelectFilter label="Winner" name="winner" value={filters.winner} options={options.winners} />
            <SelectFilter label="First player" name="first" value={filters.first} options={options.firstPlayers} />
            <label className="block min-w-0 text-xs">
              <span className="mb-1 block text-foreground/70">From</span>
              <input type="date" name="from" defaultValue={filters.from} className={control} />
            </label>
            <label className="block min-w-0 text-xs">
              <span className="mb-1 block text-foreground/70">To</span>
              <input type="date" name="to" defaultValue={filters.to} className={control} />
            </label>
            {isAos && (
              <>
            <SelectFilter
              label="Has lists"
              name="lists"
              value={filters.lists}
              options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]}
            />
            <SelectFilter
              label="Has round scores"
              name="rounds"
              value={filters.rounds}
              options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]}
            />
            <SelectFilter
              label="Rules source"
              name="rules"
              value={filters.rules === "all" ? "" : filters.rules}
              options={[
                { value: "index", label: "Index" },
                { value: "battletome", label: "Battletome" },
              ]}
            />
              </>
            )}
            <SelectFilter
              label="Sort by"
              name="sort"
              value={filters.sort}
              anyLabel={null}
              options={[
                { value: "date", label: "Date" },
                { value: "game", label: "Game number" },
                ...(isAos
                  ? [
                      { value: "points", label: "Points" },
                      { value: "plan", label: "Battleplan" },
                    ]
                  : []),
                { value: "winner", label: "Winner" },
                { value: "margin", label: "Winning margin" },
              ]}
            />
            <SelectFilter
              label="Direction"
              name="dir"
              value={filters.dir}
              anyLabel={null}
              options={[
                { value: "desc", label: "Descending" },
                { value: "asc", label: "Ascending" },
              ]}
            />
          </div>
          <div className="mt-3 flex items-center gap-3">
            <button
              type="submit"
              className="rounded bg-foreground px-3 py-1.5 text-sm font-medium text-background"
            >
              Apply filters
            </button>
            <Link href={gamesPath} className="text-sm underline underline-offset-2">
              Clear all
            </Link>
          </div>
        </details>
      </Form>

      <p className="text-sm text-foreground/70" data-testid="game-count">
        Showing {shown.length} of {allGames.length} games
      </p>

      {shown.length === 0 ? (
        <p className="text-sm">No games match these filters.</p>
      ) : (
        <table className="block w-full lg:table">
          <thead className="hidden border-b border-black/20 lg:table-header-group dark:border-white/25">
            <tr>
              <SortHeading game={game} filters={filters} sort="date" label="Game" />
              <SortHeading game={game} filters={filters} sort="margin" label="Result" />
              {isAos && <th scope="col" className="p-2 text-left text-xs font-semibold">Lists</th>}
              {isAos && <SortHeading game={game} filters={filters} sort="plan" label="Battleplan" />}
              <th scope="col" className="p-2 text-left text-xs font-semibold">First player</th>
            </tr>
          </thead>
          <tbody className="block lg:table-row-group">
            {shown.map((item) => (
              <GameRow key={item.id} scope={game} game={item} admin={admin} />
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
