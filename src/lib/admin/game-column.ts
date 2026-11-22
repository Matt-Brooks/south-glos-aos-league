import { isNotNull, eq } from "drizzle-orm";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { gameOfMode, type LeagueGame } from "../game-scope";

export interface GameLookup {
  byGame: Map<number, LeagueGame>;
  byList: Map<number, LeagueGame>;
}

/** Which game each game id and list id belongs to, including drafts and deleted games. */
export async function fetchGameLookup(db: AppDb): Promise<GameLookup> {
  const [gameRows, listRows] = await Promise.all([
    db.select({ id: schema.games.id, mode: schema.games.mode }).from(schema.games),
    db
      .select({ listId: schema.gamePlayers.listId, mode: schema.games.mode })
      .from(schema.gamePlayers)
      .innerJoin(schema.games, eq(schema.gamePlayers.gameId, schema.games.id))
      .where(isNotNull(schema.gamePlayers.listId)),
  ]);
  return {
    byGame: new Map(gameRows.map((row) => [row.id, gameOfMode(row.mode)])),
    byList: new Map(listRows.map((row) => [row.listId!, gameOfMode(row.mode)])),
  };
}

/**
 * The game an audit entry is about, read from its entity. Entries that aren't
 * about one game, such as unit data refreshes, have none.
 */
export function auditEntityGame(entity: string, lookup: GameLookup): LeagueGame | null {
  const [kind, id] = entity.split(":");
  const numeric = Number(id);
  if (!Number.isInteger(numeric)) return null;
  if (kind === "game" || kind === "game_player") return lookup.byGame.get(numeric) ?? null;
  if (kind === "list") return lookup.byList.get(numeric) ?? null;
  return null;
}
