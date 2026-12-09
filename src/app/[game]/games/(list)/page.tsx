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
import { FactionName } from "@/components/ui/badge";
import { VictoryBadge } from "@/components/ui/game-card";
import { factionColour } from "@/lib/design/factions";
import { publicData } from "@/lib/public-data";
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
  gameTitle,
  winnerLabel,
  type GameView,
} from "@/lib/games";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Games" };

const control =
  "w-full min-w-0 rounded-control border border-line-strong bg-raised px-2 py-1.5 text-sm";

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
      <span className="mb-1 block text-muted">{label}</span>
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
      className="mb-3 block rounded-card border border-line bg-surface p-3 shadow-plate transition-colors lg:mb-0 lg:table-row lg:rounded-none lg:border-x-0 lg:border-t-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:hover:bg-raised"
    >
      <td className={`${cell} lg:whitespace-nowrap`}>
        <Link
          href={gamePath(scope, `/games/${game.id}`)}
          aria-label={`View ${gameTitle(game)}`}
          className="font-display text-lg font-semibold tracking-wide uppercase underline decoration-line-strong underline-offset-2 hover:text-ember-soft"
        >
          {gameTitle(game)}
        </Link>
        <span className="ml-2 text-sm text-muted lg:ml-0 lg:block">
          {formatDate(game.playedOn)}
        </span>
        {game.pointsLevel && (
          <span className="ml-2 text-sm text-muted lg:ml-0 lg:block">
            {game.pointsLevel} pts
          </span>
        )}
      </td>
      <td className={cell}>
        <div className="space-y-2">
          {game.seats.map((seat) => (
            <div key={seat.playerId} className="min-w-0 border-l-3 pl-2" style={{ borderLeftColor: factionColour(seat.faction) }}>
              <p className="flex justify-between gap-2 text-sm">
                <span>
                  <span className={seat.isWinner ? "font-semibold" : ""}>{seat.player}</span>
                  {seat.isWinner && (
                    <span className="ml-1.5 text-xs text-win">Won</span>
                  )}
                </span>
                <span className={`font-display text-lg leading-none font-bold tabular-nums ${seat.isWinner ? "text-brass" : ""}`}>{seat.score ?? "–"}</span>
              </p>
              <p className="text-xs text-muted">
                <FactionName faction={seat.faction} />
              </p>
            </div>
          ))}
          {winner === "Tie" && <p className="text-xs font-medium">Tie</p>}
          <VictoryBadge game={game} />
        </div>
      </td>
      {scope === "aos" && (
      <td className={cell}>
          <div className="space-y-2">
            {game.seats.map((seat) => (
              <div key={seat.playerId} className="min-w-0 space-y-1">
                <span className="text-xs text-muted lg:hidden">{seat.player}&apos;s list</span>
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
        <span className="text-xs text-muted lg:hidden">Battleplan</span>
        <PlanMatch game={game} admin={admin} />
      </td>
      )}
      <td className={cell}>
        <span className="text-xs text-muted lg:hidden">First player</span>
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

  const [allGames, listText] = await Promise.all([
    publicData.games(game),
    filters.q ? publicData.listSearchText(game) : Promise.resolve(new Map<number, string>()),
  ]);
  const shown = sortGames(
    applyGameFilters(game, allGames, filters, listText, admin),
    filters.sort,
    filters.dir,
  );
  const options = filterOptions(game, allGames);
  const active = activeFilterCount(filters);

  return (
    <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
      <h1 className="page-title">Games</h1>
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
            className="rounded bg-ember px-3 py-1.5 text-sm font-medium text-on-ember"
          >
            Search
          </button>
        </div>
        )}

        <details className="plate p-3">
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
              <span className="mb-1 block text-muted">From</span>
              <input type="date" name="from" defaultValue={filters.from} className={control} />
            </label>
            <label className="block min-w-0 text-xs">
              <span className="mb-1 block text-muted">To</span>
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
              label="Result"
              name="victory"
              value={filters.victory}
              options={[
                { value: "major", label: "Major victory" },
                { value: "minor", label: "Minor victory" },
                { value: "draw", label: "Tie" },
              ]}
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
              className="rounded bg-ember px-3 py-1.5 text-sm font-medium text-on-ember"
            >
              Apply filters
            </button>
            <Link href={gamesPath} className="text-sm underline underline-offset-2">
              Clear all
            </Link>
          </div>
        </details>
      </Form>

      <p className="text-sm text-muted" data-testid="game-count">
        Showing {shown.length} of {allGames.length} games
      </p>

      {shown.length === 0 ? (
        <p className="text-sm">No games match these filters.</p>
      ) : (
        <table className="block w-full lg:table lg:overflow-hidden lg:rounded-card lg:border lg:border-line lg:bg-surface lg:shadow-plate">
          <thead className="hidden border-b border-line-strong lg:table-header-group">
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
