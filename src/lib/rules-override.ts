import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "../db/schema";
import type { RulesSource } from "./rules-source";

const { auditLog, gamePlayers } = schema;

/**
 * Sets the rules source for a list as played in one game, marks it manual so
 * re-imports leave it alone, and records the change in the audit log.
 */
export async function setListRulesSource<T extends PgQueryResultHKT>(
  db: PgDatabase<T, typeof schema>,
  input: {
    gameId: number;
    playerId: number;
    rulesSource: RulesSource;
    who: string;
  },
): Promise<void> {
  const { gameId, playerId, rulesSource, who } = input;
  const target = and(
    eq(gamePlayers.gameId, gameId),
    eq(gamePlayers.playerId, playerId),
  );

  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        listId: gamePlayers.listId,
        rulesSource: gamePlayers.rulesSource,
        rulesSourceBasis: gamePlayers.rulesSourceBasis,
      })
      .from(gamePlayers)
      .where(target)
      .for("update");

    if (!row) throw new Error("That player is not in this game");
    if (row.listId === null) throw new Error("This player has no list");

    await tx
      .update(gamePlayers)
      .set({ rulesSource, rulesSourceBasis: "manual" })
      .where(target);

    await tx.insert(auditLog).values({
      who,
      action: "set_rules_source",
      entity: `game_player:${gameId}:${playerId}`,
      before: {
        listId: row.listId,
        rulesSource: row.rulesSource,
        rulesSourceBasis: row.rulesSourceBasis,
      },
      after: { listId: row.listId, rulesSource, rulesSourceBasis: "manual" },
    });
  });
}
