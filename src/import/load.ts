import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import type {
  PgColumn,
  PgDatabase,
  PgQueryResultHKT,
} from "drizzle-orm/pg-core";
import * as schema from "../db/schema";
import { syncUnits } from "../lib/units/sync";
import { loadReference } from "./load-reference";
import type { ImportData } from "./types";

const {
  factionReleases,
  factions,
  gamePlayers,
  games,
  listTactics,
  listUnits,
  lists,
  players,
  rounds,
  tacticsScored,
  unitEnhancements,
} = schema;

function excluded<T extends Record<string, PgColumn>>(columns: T) {
  return Object.fromEntries(
    Object.entries(columns).map(([key, column]) => [
      key,
      sql.raw(`excluded."${column.name}"`),
    ]),
  ) as { [K in keyof T]: SQL };
}

/** On conflict, keeps the stored rules field when the row is manual. */
function keepIfManual(column: "rules_source" | "rules_source_basis"): SQL {
  return sql.raw(
    `CASE WHEN "game_players"."rules_source_basis" = 'manual' THEN "game_players"."${column}" ELSE excluded."${column}" END`,
  );
}

function chunks<T>(rows: T[], size = 200): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

function lookup<V>(map: Map<string, V>, key: string, kind: string): V {
  const value = map.get(key);
  if (value === undefined) throw new Error(`Unknown ${kind}: ${key}`);
  return value;
}

/**
 * Writes the import in one transaction, matching rows on stable keys. By
 * default the database wins: new games and lists are added and existing ones
 * are left alone, so admin edits survive. With `force`, existing rows are
 * updated from data/. Either way a game's status, deletion, screenshots and
 * the audit log are never touched, and neither are the rules source fields of
 * a game_players row whose rules_source_basis is "manual".
 */
export async function loadImport<T extends PgQueryResultHKT>(
  db: PgDatabase<T, typeof schema>,
  source: ImportData,
  { force = false }: { force?: boolean } = {},
): Promise<void> {
  const errors = source.issues.filter((issue) => issue.severity === "error");
  if (errors.length > 0) {
    throw new Error(
      `Import stopped. Nothing was written:\n${errors
        .map((issue) => `  [${issue.code}] ${issue.where}: ${issue.message}`)
        .join("\n")}`,
    );
  }

  await db.transaction(async (tx) => {
    const { planIds, cardIds } = await loadReference(tx, source.reference);
    const knownLists = await tx
      .select({ id: lists.id, sourceKey: lists.sourceKey })
      .from(lists);
    const knownGames = await tx
      .select({ sourceKey: games.sourceKey })
      .from(games);
    const knownListKeys = new Set(knownLists.map((row) => row.sourceKey));
    const knownGameKeys = new Set(knownGames.map((row) => row.sourceKey));
    const data = force
      ? source
      : {
          ...source,
          lists: source.lists.filter((l) => !knownListKeys.has(l.sourceKey)),
          games: source.games.filter((g) => !knownGameKeys.has(g.sourceKey)),
        };

    const playerRows = await tx
      .insert(players)
      .values(data.players)
      .onConflictDoUpdate({
        target: players.name,
        set: excluded({
          isLeagueMember: players.isLeagueMember,
          isStandIn: players.isStandIn,
        }),
      })
      .returning({ id: players.id, name: players.name });
    const playerIds = new Map(playerRows.map((r) => [r.name, r.id]));

    const factionRows = await tx
      .insert(factions)
      .values(data.factions)
      .onConflictDoUpdate({
        target: factions.name,
        set: excluded({ aliases: factions.aliases }),
      })
      .returning({ id: factions.id, name: factions.name });
    const factionIds = new Map(factionRows.map((r) => [r.name, r.id]));

    if (data.factionReleases.length > 0) {
      await tx
        .insert(factionReleases)
        .values(
          data.factionReleases.map(({ faction, ...release }) => ({
            ...release,
            factionId: lookup(factionIds, faction, "faction"),
          })),
        )
        .onConflictDoUpdate({
          target: [factionReleases.factionId, factionReleases.edition],
          set: excluded({
            battletomeRelease: factionReleases.battletomeRelease,
            notes: factionReleases.notes,
          }),
        });
    }

    const cardId = (name: string, season: string) => lookup(cardIds, `${name}|${season}`, "tactic card");

    // Rows written by this run. New games can still link to existing lists.
    const writtenListIds: number[] = [];
    const listIds = new Map<string, number>(
      knownLists.map((row) => [row.sourceKey, row.id]),
    );
    for (const batch of chunks(data.lists)) {
      const inserted = await tx
        .insert(lists)
        .values(
          batch.map(({ units: _units, tactics: _tactics, tacticCards, faction, ...list }) => ({
            ...list,
            factionId: lookup(factionIds, faction, "faction"),
            tacticCard1Id: tacticCards ? cardId(tacticCards[0], list.handbookYear) : null,
            tacticCard2Id: tacticCards ? cardId(tacticCards[1], list.handbookYear) : null,
          })),
        )
        .onConflictDoUpdate({
          target: lists.sourceKey,
          set: {
            ...excluded({
              name: lists.name,
              points: lists.points,
              postedAt: lists.postedAt,
              postedBy: lists.postedBy,
              sourceApp: lists.sourceApp,
              factionId: lists.factionId,
              battleFormation: lists.battleFormation,
              battleFormationPoints: lists.battleFormationPoints,
              armyOfRenown: lists.armyOfRenown,
              spellLore: lists.spellLore,
              prayerLore: lists.prayerLore,
              manifestationLore: lists.manifestationLore,
              manifestationLorePoints: lists.manifestationLorePoints,
              factionTerrain: lists.factionTerrain,
              factionTerrainPoints: lists.factionTerrainPoints,
              drops: lists.drops,
              wounds: lists.wounds,
              handbookYear: lists.handbookYear,
              tacticCard1Id: lists.tacticCard1Id,
              tacticCard2Id: lists.tacticCard2Id,
            }),
            // Any pasted text no longer describes the forced contents.
            rawText: sql`NULL`,
          },
        })
        .returning({ id: lists.id, sourceKey: lists.sourceKey });
      for (const row of inserted) {
        listIds.set(row.sourceKey, row.id);
        writtenListIds.push(row.id);
      }
    }

    // Existing lists keep their contents, but gain cards they don't have yet.
    for (const list of source.lists) {
      if (!list.tacticCards) continue;
      await tx
        .update(lists)
        .set({
          tacticCard1Id: cardId(list.tacticCards[0], list.handbookYear),
          tacticCard2Id: cardId(list.tacticCards[1], list.handbookYear),
        })
        .where(
          and(
            eq(lists.sourceKey, list.sourceKey),
            isNull(lists.tacticCard1Id),
            isNull(lists.tacticCard2Id),
            eq(lists.handbookYear, list.handbookYear),
          ),
        );
    }

    const importedListIds = writtenListIds;
    if (importedListIds.length > 0) {
      await tx.delete(listUnits).where(inArray(listUnits.listId, importedListIds));
      await tx
        .delete(listTactics)
        .where(inArray(listTactics.listId, importedListIds));
    }

    const unitRows = data.lists.flatMap((list) =>
      list.units.map(({ enhancements: _enhancements, ...unit }) => ({
        ...unit,
        listId: lookup(listIds, list.sourceKey, "list"),
      })),
    );
    const unitIds = new Map<string, number>();
    for (const batch of chunks(unitRows)) {
      const inserted = await tx.insert(listUnits).values(batch).returning({
        id: listUnits.id,
        listId: listUnits.listId,
        position: listUnits.position,
      });
      for (const row of inserted) {
        unitIds.set(`${row.listId}:${row.position}`, row.id);
      }
    }

    const enhancementRows = data.lists.flatMap((list) => {
      const listId = lookup(listIds, list.sourceKey, "list");
      return list.units.flatMap((unit) =>
        unit.enhancements.map((enhancement) => ({
          ...enhancement,
          listUnitId: lookup(unitIds, `${listId}:${unit.position}`, "unit"),
        })),
      );
    });
    for (const batch of chunks(enhancementRows)) {
      await tx.insert(unitEnhancements).values(batch);
    }

    const tacticRows = data.lists.flatMap((list) =>
      list.tactics.map((tactic) => ({
        ...tactic,
        listId: lookup(listIds, list.sourceKey, "list"),
      })),
    );
    for (const batch of chunks(tacticRows)) {
      await tx.insert(listTactics).values(batch);
    }

    const gameIds = new Map<string, number>();
    for (const batch of chunks(data.games)) {
      const inserted = await tx
        .insert(games)
        .values(
          batch.map((game) => ({
            sourceKey: game.sourceKey,
            gameNumber: game.gameNumber,
            playedOn: game.playedOn,
            recordedOn: game.recordedOn,
            mode: game.mode,
            pointsLevel: game.pointsLevel,
            handbookYear: game.handbookYear,
            battleplanId: game.battleplan
              ? lookup(
                  planIds,
                  `${game.battleplan}|${game.handbookYear}`,
                  "battleplan",
                )
              : null,
            battleplanMatchConfidence: game.battleplanMatchConfidence,
            battleplanMatchNotes: game.battleplanMatchNotes,
            firstPlayerId: game.firstPlayer
              ? lookup(playerIds, game.firstPlayer, "player")
              : null,
            firstPlayerSource: game.firstPlayerSource,
            status: "confirmed" as const,
            notes: game.notes,
            source: game.source,
            roundScoresSource: game.roundScoresSource,
            roundScoresNotes: game.roundScoresNotes,
          })),
        )
        .onConflictDoUpdate({
          target: games.sourceKey,
          set: excluded({
            gameNumber: games.gameNumber,
            playedOn: games.playedOn,
            recordedOn: games.recordedOn,
            mode: games.mode,
            pointsLevel: games.pointsLevel,
            handbookYear: games.handbookYear,
            battleplanId: games.battleplanId,
            battleplanMatchConfidence: games.battleplanMatchConfidence,
            battleplanMatchNotes: games.battleplanMatchNotes,
            firstPlayerId: games.firstPlayerId,
            firstPlayerSource: games.firstPlayerSource,
            notes: games.notes,
            source: games.source,
            roundScoresSource: games.roundScoresSource,
            roundScoresNotes: games.roundScoresNotes,
          }),
        })
        .returning({ id: games.id, sourceKey: games.sourceKey });
      for (const row of inserted) {
        if (row.sourceKey) gameIds.set(row.sourceKey, row.id);
      }
    }

    const importedGameIds = [...gameIds.values()];
    if (importedGameIds.length === 0) {
      // Nothing new to load, but units may still need matching, such as after a migration.
      await syncUnits(tx);
      return;
    }
    await tx.delete(rounds).where(inArray(rounds.gameId, importedGameIds));
    await tx
      .delete(tacticsScored)
      .where(inArray(tacticsScored.gameId, importedGameIds));

    const seatRows = data.games.flatMap((game) =>
      game.players.map(({ player, faction, listKey, ...seat }) => ({
        ...seat,
        gameId: lookup(gameIds, game.sourceKey, "game"),
        playerId: lookup(playerIds, player, "player"),
        factionId: faction ? lookup(factionIds, faction, "faction") : null,
        listId: listKey ? lookup(listIds, listKey, "list") : null,
      })),
    );
    for (const batch of chunks(seatRows)) {
      await tx
        .insert(gamePlayers)
        .values(batch)
        .onConflictDoUpdate({
          target: [gamePlayers.gameId, gamePlayers.playerId],
          // A manual decision survives, but other corrections still apply.
          set: {
            ...excluded({
              factionId: gamePlayers.factionId,
              recordedFaction: gamePlayers.recordedFaction,
              score: gamePlayers.score,
              isWinner: gamePlayers.isWinner,
              isFirst: gamePlayers.isFirst,
              listId: gamePlayers.listId,
              listMatchConfidence: gamePlayers.listMatchConfidence,
              listMatchNotes: gamePlayers.listMatchNotes,
            }),
            rulesSource: keepIfManual("rules_source"),
            rulesSourceBasis: keepIfManual("rules_source_basis"),
          },
        });
    }

    // Remove seats no longer in the source, but never a manual row.
    const wantedSeats = new Set(
      seatRows.map((seat) => `${seat.gameId}:${seat.playerId}`),
    );
    const existingSeats = await tx
      .select({
        gameId: gamePlayers.gameId,
        playerId: gamePlayers.playerId,
        basis: gamePlayers.rulesSourceBasis,
      })
      .from(gamePlayers)
      .where(inArray(gamePlayers.gameId, importedGameIds));
    for (const seat of existingSeats) {
      if (
        seat.basis !== "manual" &&
        !wantedSeats.has(`${seat.gameId}:${seat.playerId}`)
      ) {
        await tx
          .delete(gamePlayers)
          .where(
            and(
              eq(gamePlayers.gameId, seat.gameId),
              eq(gamePlayers.playerId, seat.playerId),
            ),
          );
      }
    }

    const roundRows = data.games.flatMap((game) =>
      game.rounds.map(({ player, ...round }) => ({
        ...round,
        gameId: lookup(gameIds, game.sourceKey, "game"),
        playerId: lookup(playerIds, player, "player"),
      })),
    );
    for (const batch of chunks(roundRows)) {
      await tx.insert(rounds).values(batch);
    }

    const scoredRows = data.games.flatMap((game) =>
      game.tacticsScored.map(({ player, ...scored }) => ({
        ...scored,
        gameId: lookup(gameIds, game.sourceKey, "game"),
        playerId: lookup(playerIds, player, "player"),
      })),
    );
    for (const batch of chunks(scoredRows)) {
      await tx.insert(tacticsScored).values(batch);
    }
    await syncUnits(tx);
  });
}
