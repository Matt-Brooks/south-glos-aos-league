import { asc, desc, eq } from "drizzle-orm";
import type { AppDb } from "../db";
import * as schema from "../db/schema";
import type { Confidence } from "../import/types";
import type { RulesSource, RulesSourceBasis } from "./rules-source";

const {
  battleplans,
  factionReleases,
  factions,
  gamePlayers,
  games,
  lists,
  players,
} = schema;

export interface SeatView {
  playerId: number;
  player: string;
  /** Always the canonical faction name, never the recorded spelling. */
  faction: string | null;
  score: number | null;
  isWinner: boolean;
  isFirst: boolean;
  listId: number | null;
  listName: string | null;
  listPoints: number | null;
  battleFormation: string | null;
  listMatchConfidence: Confidence | null;
  listMatchNotes: string | null;
  rulesSource: RulesSource | null;
  rulesSourceBasis: RulesSourceBasis | null;
  release: { date: string; notes: string | null } | null;
}

export interface GameView {
  id: number;
  gameNumber: number | null;
  playedOn: string;
  mode: "standard" | "spearhead";
  pointsLevel: number | null;
  battleplan: string | null;
  battleplanMatchConfidence: Confidence | null;
  seats: SeatView[];
}

export type RulesFilter = "all" | RulesSource;

export function parseRulesFilter(value: unknown): RulesFilter {
  return value === "index" || value === "battletome" ? value : "all";
}

/** Keeps games where at least one played list uses that rules source. */
export function filterGamesByRules(
  all: GameView[],
  filter: RulesFilter,
): GameView[] {
  if (filter === "all") return all;
  return all.filter((game) =>
    game.seats.some(
      (seat) => seat.listId !== null && seat.rulesSource === filter,
    ),
  );
}

export async function fetchGames(
  db: AppDb,
  gameId?: number,
): Promise<GameView[]> {
  const gameQuery = db
    .select({
      id: games.id,
      gameNumber: games.gameNumber,
      playedOn: games.playedOn,
      mode: games.mode,
      pointsLevel: games.pointsLevel,
      battleplan: battleplans.name,
      battleplanMatchConfidence: games.battleplanMatchConfidence,
    })
    .from(games)
    .leftJoin(battleplans, eq(games.battleplanId, battleplans.id));
  const gameRows = await (gameId === undefined
    ? gameQuery
    : gameQuery.where(eq(games.id, gameId))
  ).orderBy(desc(games.playedOn), desc(games.id));

  const seatQuery = db
    .select({
      gameId: gamePlayers.gameId,
      factionId: gamePlayers.factionId,
      playerId: gamePlayers.playerId,
      player: players.name,
      faction: factions.name,
      score: gamePlayers.score,
      isWinner: gamePlayers.isWinner,
      isFirst: gamePlayers.isFirst,
      listId: gamePlayers.listId,
      listName: lists.name,
      listPoints: lists.points,
      battleFormation: lists.battleFormation,
      listMatchConfidence: gamePlayers.listMatchConfidence,
      listMatchNotes: gamePlayers.listMatchNotes,
      rulesSource: gamePlayers.rulesSource,
      rulesSourceBasis: gamePlayers.rulesSourceBasis,
    })
    .from(gamePlayers)
    .innerJoin(players, eq(gamePlayers.playerId, players.id))
    .leftJoin(factions, eq(gamePlayers.factionId, factions.id))
    .leftJoin(lists, eq(gamePlayers.listId, lists.id));
  const seatRows = await (gameId === undefined
    ? seatQuery
    : seatQuery.where(eq(gamePlayers.gameId, gameId))
  ).orderBy(asc(players.name));

  const releaseRows = await db
    .select()
    .from(factionReleases)
    .orderBy(asc(factionReleases.battletomeRelease));
  const releases = new Map(
    releaseRows.map((r) => [
      r.factionId,
      { date: r.battletomeRelease, notes: r.notes },
    ]),
  );

  const seatsByGame = new Map<number, SeatView[]>();
  for (const { gameId: id, factionId, ...seat } of seatRows) {
    const release = factionId === null ? null : (releases.get(factionId) ?? null);
    const seats = seatsByGame.get(id) ?? [];
    seats.push({ ...seat, release });
    seatsByGame.set(id, seats);
  }

  return gameRows.map((game) => ({
    ...game,
    seats: seatsByGame.get(game.id) ?? [],
  }));
}
