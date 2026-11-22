import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNotNull, max, sql } from "drizzle-orm";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { ADMIN_FIRST_PLAYER_SOURCE } from "../confidence";
import { formatList, parseList, type ParsedList } from "../list-parser";
import { defaultRulesSource } from "../rules-source";
import {
  ROUND_NUMBERS,
  emptyRounds,
  finalScore,
  roundTotal,
  validateGame,
  type GameInput,
  type SaveStatus,
  type ScoringMode,
  type SeatInput,
} from "./game-input";

const {
  auditLog,
  battleplans,
  factionReleases,
  factions,
  gamePlayers,
  games,
  listTactics,
  listUnits,
  lists,
  players,
  rounds,
  screenshots,
  tacticsScored,
  unitEnhancements,
} = schema;

export const ADMIN_SOURCE = "Admin";
const ADMIN_ROUND_SOURCE = "Entered in admin";
const PASTED_LIST_NOTE = "List pasted in admin for this game.";

type Tx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];

/** A problem the admin can fix. Its messages are safe to show. */
export class AdminInputError extends Error {
  constructor(readonly messages: string[]) {
    super(messages.join(" "));
  }
}

async function gameSnapshot(tx: Tx, gameId: number) {
  const [game] = await tx.select().from(games).where(eq(games.id, gameId));
  if (!game) return null;
  const [seatRows, roundRows, scoredRows, shotRows] = await Promise.all([
    tx.select().from(gamePlayers).where(eq(gamePlayers.gameId, gameId)).orderBy(asc(gamePlayers.playerId)),
    tx.select().from(rounds).where(eq(rounds.gameId, gameId)).orderBy(asc(rounds.playerId), asc(rounds.round)),
    tx
      .select()
      .from(tacticsScored)
      .where(eq(tacticsScored.gameId, gameId))
      .orderBy(asc(tacticsScored.playerId), asc(tacticsScored.round), asc(tacticsScored.tactic)),
    tx.select().from(screenshots).where(eq(screenshots.gameId, gameId)).orderBy(asc(screenshots.id)),
  ]);
  return { game, seats: seatRows, rounds: roundRows, tacticsScored: scoredRows, screenshots: shotRows };
}

async function writeListContents(tx: Tx, listId: number, parsed: ParsedList, previousSources = new Map<string, string | null>()) {
  for (const unit of parsed.units) {
    const { enhancements, ...row } = unit;
    const [inserted] = await tx
      .insert(listUnits)
      .values({ ...row, listId })
      .returning({ id: listUnits.id });
    if (enhancements.length > 0) {
      await tx
        .insert(unitEnhancements)
        .values(enhancements.map((e) => ({ ...e, listUnitId: inserted.id })));
    }
  }
  const tactics = [...new Set(parsed.tactics)];
  if (tactics.length > 0) {
    await tx.insert(listTactics).values(
      tactics.map((tactic) => ({
        listId,
        tactic,
        source: previousSources.get(tactic) ?? "List text",
      })),
    );
  }
}

const listColumns = (parsed: ParsedList, factionId: number, rawText: string) => ({
  name: parsed.name,
  points: parsed.points,
  factionId,
  battleFormation: parsed.battleFormation,
  battleFormationPoints: parsed.battleFormationPoints,
  armyOfRenown: parsed.armyOfRenown,
  spellLore: parsed.spellLore,
  prayerLore: parsed.prayerLore,
  manifestationLore: parsed.manifestationLore,
  manifestationLorePoints: parsed.manifestationLorePoints,
  factionTerrain: parsed.factionTerrain,
  factionTerrainPoints: parsed.factionTerrainPoints,
  drops: parsed.drops,
  wounds: parsed.wounds,
  rawText,
});

/** Resolves the list for a seat, creating one from pasted text if needed. */
async function resolveSeatList(
  tx: Tx,
  seat: SeatInput,
  input: GameInput,
  seatIndex: number,
  factionNames: Map<number, string>,
  factionIds: Map<string, number>,
  who: string,
  previous?: { listId: number | null; factionId: number | null },
): Promise<number | null> {
  if (seat.listMode === "none") return null;
  if (seat.listMode === "keep") {
    const [row] = await tx
      .select({ id: lists.id, factionId: lists.factionId, name: factions.name })
      .from(lists)
      .innerJoin(factions, eq(lists.factionId, factions.id))
      .where(eq(lists.id, seat.listId!));
    if (!row) throw new AdminInputError(["That list no longer exists."]);
    const unchanged = previous?.listId === row.id && previous.factionId === seat.factionId;
    if (!unchanged && seat.factionId !== null && seat.factionId !== row.factionId) {
      throw new AdminInputError([
        `Player ${seatIndex + 1} is playing ${factionNames.get(seat.factionId)} but the list is ${row.name}.`,
      ]);
    }
    return row.id;
  }

  const result = parseList(seat.listText);
  if (!result.ok) throw new AdminInputError([result.error]);
  const { list: parsed } = result;
  const factionId = parsed.faction ? factionIds.get(parsed.faction) : undefined;
  if (factionId === undefined) {
    throw new AdminInputError([`Unrecognised list faction "${parsed.recordedFaction}".`]);
  }
  if (seat.factionId !== null && seat.factionId !== factionId) {
    throw new AdminInputError([
      `Player ${seatIndex + 1} is playing ${factionNames.get(seat.factionId)} but the list is ${parsed.faction}.`,
    ]);
  }

  const [created] = await tx
    .insert(lists)
    .values({
      ...listColumns(parsed, factionId, seat.listText),
      sourceKey: `admin:${randomUUID()}`,
      sourceApp: parsed.sourceApp ?? "Pasted in admin",
      postedAt: `${input.playedOn} 00:00:00`,
      postedBy: null,
      handbookYear: parsed.handbookYear ?? input.handbookYear,
    })
    .returning({ id: lists.id });
  await writeListContents(tx, created.id, parsed);
  await tx.insert(auditLog).values({
    who,
    action: "create_list",
    entity: `list:${created.id}`,
    before: null,
    after: {
      name: parsed.name,
      points: parsed.points,
      calculatedPoints: result.calculatedPoints,
      pointsOverride: !result.pointsMatch,
    },
  });
  return created.id;
}

export async function saveGame(
  db: AppDb,
  params: { gameId?: number; input: GameInput; status: SaveStatus; who: string },
): Promise<number> {
  const { gameId, input, status, who } = params;
  const newGameKey = `admin:${input.draftId}`;

  return db.transaction(async (tx) => {
    if (gameId === undefined) {
      // A retried submit returns the game the first attempt already created.
      const [duplicate] = await tx
        .select({ id: games.id })
        .from(games)
        .where(eq(games.sourceKey, newGameKey));
      if (duplicate) return duplicate.id;
    } else {
      await tx.select({ id: games.id }).from(games).where(eq(games.id, gameId)).for("update");
    }

    const before = gameId === undefined ? null : await gameSnapshot(tx, gameId);
    if (gameId !== undefined && !before) throw new AdminInputError(["That game no longer exists."]);
    if (before?.game.deletedAt) throw new AdminInputError(["Restore this game before editing it."]);
    if (before && before.game.mode !== input.mode) {
      throw new AdminInputError(["A saved game's mode can't be changed."]);
    }

    const errors = validateGame(input, status, {
      // A result with no score or faction came from the source, so it can stay.
      allowMissingScores:
        before?.seats.some((seat) => seat.score === null || seat.factionId === null) ?? false,
      existingScreenshots: before?.screenshots.map((shot) => shot.path) ?? [],
    });
    if (errors.length > 0) throw new AdminInputError(errors);

    const playerIds = input.seats.map((seat) => seat.playerId!);
    const knownPlayers = await tx.select({ id: players.id }).from(players).where(inArray(players.id, playerIds));
    if (knownPlayers.length !== 2) throw new AdminInputError(["Choose two existing players."]);

    const factionRows = await tx.select({ id: factions.id, name: factions.name }).from(factions);
    const factionNames = new Map(factionRows.map((f) => [f.id, f.name]));
    const factionIds = new Map(factionRows.map((f) => [f.name, f.id]));
    if (input.seats.some((seat) => seat.factionId !== null && !factionNames.has(seat.factionId))) {
      throw new AdminInputError(["Choose a valid faction."]);
    }

    const releaseRows = await tx
      .select({ faction: factions.name, battletomeRelease: factionReleases.battletomeRelease })
      .from(factionReleases)
      .innerJoin(factions, eq(factionReleases.factionId, factions.id));

    const isStandard = input.mode === "standard";
    const planName = isStandard ? input.battleplan.trim() : "";
    let battleplanId: number | null = null;
    if (planName) {
      const year = input.handbookYear!;
      const planWhere = and(eq(battleplans.name, planName), eq(battleplans.handbookYear, year));
      let [plan] = await tx.select({ id: battleplans.id }).from(battleplans).where(planWhere);
      if (!plan) {
        [plan] = await tx
          .insert(battleplans)
          .values({ name: planName, handbookYear: year })
          .returning({ id: battleplans.id });
        await tx.insert(auditLog).values({
          who,
          action: "create_battleplan",
          entity: `battleplan:${plan.id}`,
          before: null,
          after: { name: planName, handbookYear: year },
        });
      }
      battleplanId = plan.id;
    }

    // A value the admin did not change keeps its recorded confidence.
    const planUnchanged = before?.game.battleplanId === battleplanId;
    const firstUnchanged = before?.game.firstPlayerId === input.firstPlayerId;

    let gameNumber = before?.game.gameNumber ?? null;
    if (isStandard && status === "confirmed" && gameNumber === null) {
      await tx.execute(sql`LOCK TABLE games IN SHARE ROW EXCLUSIVE MODE`);
      const [{ highest }] = await tx
        .select({ highest: max(games.gameNumber) })
        .from(games)
        .where(isNotNull(games.gameNumber));
      gameNumber = (highest ?? 0) + 1;
    }

    const roundRows = playerIds.flatMap((playerId, index) =>
      input.scoring === "manual"
        ? []
        : ROUND_NUMBERS.flatMap((round) => {
            const cell = input.seats[index].rounds[round - 1];
            const total = roundTotal(cell, input.scoring);
            if (total === null) return [];
            const split = input.scoring === "split";
            return [{
              playerId,
              round,
              objectives: split ? cell.objectives : null,
              tactics: split ? cell.tactics : null,
              total,
            }];
          }),
    );
    const scoredRows = playerIds.flatMap((playerId, index) =>
      input.scoring === "split"
        ? [...new Map(input.seats[index].tacticsScored.map((t) => [`${t.tactic}|${t.round}`, t])).values()].map(
            (t) => ({ playerId, tactic: t.tactic, round: t.round }),
          )
        : [],
    );
    const fingerprint = (rows: object[]) =>
      JSON.stringify(rows.map((row) => JSON.stringify(row)).sort());
    const stripRound = (r: typeof schema.rounds.$inferSelect) => ({
      playerId: r.playerId, round: r.round, objectives: r.objectives, tactics: r.tactics, total: r.total,
    });
    const roundsUnchanged =
      !!before && fingerprint(before.rounds.map(stripRound)) === fingerprint(roundRows);

    const values = {
      playedOn: input.playedOn,
      pointsLevel: isStandard ? input.pointsLevel : null,
      handbookYear: isStandard ? input.handbookYear : null,
      battleplanId,
      battleplanMatchConfidence: planUnchanged
        ? before!.game.battleplanMatchConfidence
        : battleplanId === null ? null : ("High" as const),
      battleplanMatchNotes: planUnchanged ? before!.game.battleplanMatchNotes : null,
      firstPlayerId: input.firstPlayerId,
      firstPlayerSource: firstUnchanged
        ? before!.game.firstPlayerSource
        : input.firstPlayerId === null ? null : ADMIN_FIRST_PLAYER_SOURCE,
      status,
      gameNumber,
      // An untouched note keeps its stored form, including an empty string.
      notes:
        before && input.notes.trim() === (before.game.notes ?? "").trim()
          ? before.game.notes
          : input.notes.trim() || null,
      roundScoresSource: roundsUnchanged
        ? before!.game.roundScoresSource
        : roundRows.length > 0 ? ADMIN_ROUND_SOURCE : null,
    };

    let id: number;
    if (gameId === undefined) {
      const [created] = await tx
        .insert(games)
        .values({ ...values, mode: input.mode, source: ADMIN_SOURCE, sourceKey: newGameKey })
        .returning({ id: games.id });
      id = created.id;
    } else {
      id = gameId;
      await tx.update(games).set(values).where(eq(games.id, id));
    }

    await tx.delete(gamePlayers).where(
      and(eq(gamePlayers.gameId, id), sql`${gamePlayers.playerId} NOT IN (${sql.join(playerIds, sql`, `)})`),
    );

    const scores = input.seats.map((seat) => finalScore(seat, input.scoring));
    const bothScored = scores[0] !== null && scores[1] !== null;
    for (const [index, seat] of input.seats.entries()) {
      const playerId = seat.playerId!;
      const previous = before?.seats.find((row) => row.playerId === playerId);
      const listId = await resolveSeatList(tx, seat, input, index, factionNames, factionIds, who, previous);
      const listUnchanged = !!previous && previous.listId === listId;
      const factionName = seat.factionId === null ? null : factionNames.get(seat.factionId)!;
      const computed =
        isStandard && factionName
          ? defaultRulesSource(input.playedOn, factionName, releaseRows, () => {})
          : null;
      const manual = previous?.rulesSourceBasis === "manual";
      const other = scores[1 - index];
      const row = {
        factionId: seat.factionId,
        recordedFaction:
          previous && previous.factionId === seat.factionId ? previous.recordedFaction : factionName,
        score: scores[index],
        // With no scores to compare, keep the result the source recorded.
        isWinner: bothScored ? scores[index]! > other! : (previous?.isWinner ?? false),
        isFirst: input.firstPlayerId === playerId,
        listId,
        listMatchConfidence: listUnchanged
          ? previous.listMatchConfidence
          : listId === null ? null : ("High" as const),
        listMatchNotes: listUnchanged
          ? previous.listMatchNotes
          : listId === null ? null : PASTED_LIST_NOTE,
        rulesSource: manual ? previous.rulesSource : computed,
        rulesSourceBasis: manual ? ("manual" as const) : computed ? ("date_comparison" as const) : null,
      };
      await tx
        .insert(gamePlayers)
        .values({ ...row, gameId: id, playerId })
        .onConflictDoUpdate({ target: [gamePlayers.gameId, gamePlayers.playerId], set: row });
    }

    await tx.delete(rounds).where(eq(rounds.gameId, id));
    if (roundRows.length > 0) {
      await tx.insert(rounds).values(roundRows.map((row) => ({ ...row, gameId: id })));
    }
    await tx.delete(tacticsScored).where(eq(tacticsScored.gameId, id));
    if (scoredRows.length > 0) {
      await tx.insert(tacticsScored).values(scoredRows.map((row) => ({ ...row, gameId: id })));
    }

    const wanted = new Set(input.screenshots.map((shot) => `${shot.kind}|${shot.url}`));
    const kept = new Set<string>();
    for (const shot of before?.screenshots ?? []) {
      const key = `${shot.kind}|${shot.path}`;
      if (wanted.has(key)) kept.add(key);
      else await tx.delete(screenshots).where(eq(screenshots.id, shot.id));
    }
    const added = [...new Map(input.screenshots.map((s) => [`${s.kind}|${s.url}`, s])).entries()]
      .filter(([key]) => !kept.has(key))
      .map(([, shot]) => ({ gameId: id, kind: shot.kind, path: shot.url }));
    if (added.length > 0) await tx.insert(screenshots).values(added);

    await tx.insert(auditLog).values({
      who,
      action: before ? "update_game" : "create_game",
      entity: `game:${id}`,
      before,
      after: await gameSnapshot(tx, id),
    });
    return id;
  });
}

export async function setGameDeleted(
  db: AppDb,
  params: { gameId: number; deleted: boolean; who: string; now?: Date },
): Promise<void> {
  const { gameId, deleted, who, now = new Date() } = params;
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(games).where(eq(games.id, gameId)).for("update");
    if (!row) throw new AdminInputError(["That game no longer exists."]);
    if (!!row.deletedAt === deleted) return;
    const deletedAt = deleted ? now : null;
    await tx.update(games).set({ deletedAt }).where(eq(games.id, gameId));
    await tx.insert(auditLog).values({
      who,
      action: deleted ? "delete_game" : "restore_game",
      entity: `game:${gameId}`,
      before: { deletedAt: row.deletedAt },
      after: { deletedAt },
    });
  });
}

export async function saveList(
  db: AppDb,
  params: { listId: number; text: string; pointsOverride: boolean; who: string },
): Promise<void> {
  const { listId, text, pointsOverride, who } = params;
  const result = parseList(text);
  if (!result.ok) throw new AdminInputError([result.error]);
  const { list: parsed, calculatedPoints, pointsMatch } = result;
  if (!parsed.faction) {
    throw new AdminInputError([`Unrecognised faction "${parsed.recordedFaction}".`]);
  }
  if (!pointsMatch && !pointsOverride) {
    throw new AdminInputError([
      `The list states ${parsed.points} points but adds up to ${calculatedPoints}. Fix it or tick the override.`,
    ]);
  }

  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(lists).where(eq(lists.id, listId)).for("update");
    if (!row) throw new AdminInputError(["That list no longer exists."]);
    const [faction] = await tx
      .select({ id: factions.id })
      .from(factions)
      .where(eq(factions.name, parsed.faction!));
    if (!faction) throw new AdminInputError(["Unrecognised faction."]);

    const mismatched = await tx
      .select({ gameId: gamePlayers.gameId })
      .from(gamePlayers)
      .where(and(eq(gamePlayers.listId, listId), sql`${gamePlayers.factionId} IS DISTINCT FROM ${faction.id}`));
    if (mismatched.length > 0) {
      throw new AdminInputError([
        `This list is used in ${mismatched.length} game(s) with a different faction, so its faction can't change to ${parsed.faction}.`,
      ]);
    }

    const previousTactics = await tx.select().from(listTactics).where(eq(listTactics.listId, listId));
    const previousUnits = await tx
      .select()
      .from(listUnits)
      .where(eq(listUnits.listId, listId))
      .orderBy(asc(listUnits.position));

    await tx.delete(listUnits).where(eq(listUnits.listId, listId));
    await tx.delete(listTactics).where(eq(listTactics.listId, listId));
    await tx
      .update(lists)
      .set({
        ...listColumns(parsed, faction.id, text),
        handbookYear: parsed.handbookYear ?? row.handbookYear,
      })
      .where(eq(lists.id, listId));
    await writeListContents(
      tx,
      listId,
      parsed,
      new Map(previousTactics.map((t) => [t.tactic, t.source])),
    );
    await tx.insert(auditLog).values({
      who,
      action: "update_list",
      entity: `list:${listId}`,
      before: { list: row, units: previousUnits, tactics: previousTactics },
      after: {
        name: parsed.name,
        points: parsed.points,
        calculatedPoints,
        pointsOverride: !pointsMatch,
        text,
      },
    });
  });
}

/** The current text of a list: what was pasted, or rebuilt for imported lists. */
export async function fetchListForEdit(db: AppDb, listId: number) {
  const [row] = await db
    .select({ list: lists, faction: factions.name })
    .from(lists)
    .innerJoin(factions, eq(lists.factionId, factions.id))
    .where(eq(lists.id, listId));
  if (!row) return null;
  const [unitRows, tacticRows, uses] = await Promise.all([
    db.select().from(listUnits).where(eq(listUnits.listId, listId)).orderBy(asc(listUnits.position)),
    db.select().from(listTactics).where(eq(listTactics.listId, listId)).orderBy(asc(listTactics.tactic)),
    db
      .select({ gameId: gamePlayers.gameId, gameNumber: games.gameNumber, playedOn: games.playedOn })
      .from(gamePlayers)
      .innerJoin(games, eq(gamePlayers.gameId, games.id))
      .where(eq(gamePlayers.listId, listId))
      .orderBy(asc(games.playedOn)),
  ]);
  const enhancementRows =
    unitRows.length === 0
      ? []
      : await db
          .select()
          .from(unitEnhancements)
          .where(inArray(unitEnhancements.listUnitId, unitRows.map((u) => u.id)))
          .orderBy(asc(unitEnhancements.id));
  const text =
    row.list.rawText ??
    formatList({
      ...row.list,
      faction: row.faction,
      tactics: tacticRows.map((t) => t.tactic),
      units: unitRows.map((unit) => ({
        position: unit.position,
        regimentIndex: unit.regimentIndex,
        regimentName: unit.regimentName,
        name: unit.name,
        points: unit.points,
        isGeneral: unit.isGeneral,
        isReinforced: unit.isReinforced,
        kind: unit.kind,
        enhancements: enhancementRows
          .filter((e) => e.listUnitId === unit.id)
          .map((e) => ({ name: e.name, points: e.points, includedInUnitPoints: e.includedInUnitPoints })),
      })),
    });
  return { id: row.list.id, name: row.list.name, points: row.list.points, faction: row.faction, text, uses };
}

/** Loads a saved game into the wizard's shape, without inventing any values. */
export async function fetchGameInput(db: AppDb, gameId: number) {
  const [game] = await db
    .select({ game: games, battleplan: battleplans.name })
    .from(games)
    .leftJoin(battleplans, eq(games.battleplanId, battleplans.id))
    .where(eq(games.id, gameId));
  if (!game) return null;
  const [seatRows, roundRows, scoredRows, shotRows] = await Promise.all([
    db
      .select({ seat: gamePlayers, listName: lists.name, listPoints: lists.points })
      .from(gamePlayers)
      .leftJoin(lists, eq(gamePlayers.listId, lists.id))
      .where(eq(gamePlayers.gameId, gameId))
      .orderBy(asc(gamePlayers.playerId)),
    db.select().from(rounds).where(eq(rounds.gameId, gameId)),
    db.select().from(tacticsScored).where(eq(tacticsScored.gameId, gameId)),
    db.select().from(screenshots).where(eq(screenshots.gameId, gameId)).orderBy(asc(screenshots.id)),
  ]);
  if (seatRows.length !== 2) return null;

  const scoring: ScoringMode =
    roundRows.length === 0 ? "manual" : roundRows.every((r) => r.objectives !== null) ? "split" : "totals";
  const listIds = seatRows.flatMap(({ seat }) => (seat.listId === null ? [] : [seat.listId]));
  const tacticRows =
    listIds.length === 0
      ? []
      : await db.select().from(listTactics).where(inArray(listTactics.listId, listIds));

  const seats = seatRows.map(({ seat }): SeatInput => {
    const cells = emptyRounds();
    for (const row of roundRows.filter((r) => r.playerId === seat.playerId)) {
      cells[row.round - 1] = { objectives: row.objectives, tactics: row.tactics, total: row.total };
    }
    return {
      playerId: seat.playerId,
      factionId: seat.factionId,
      listMode: seat.listId === null ? "none" : "keep",
      listId: seat.listId,
      listText: "",
      pointsOverride: false,
      rounds: cells,
      tacticsScored: scoredRows
        .filter((t) => t.playerId === seat.playerId)
        .map((t) => ({ tactic: t.tactic, round: t.round })),
      manualScore: seat.score,
    };
  }) as [SeatInput, SeatInput];

  const input: GameInput = {
    draftId: `game-${gameId}`,
    playedOn: game.game.playedOn,
    mode: game.game.mode,
    pointsLevel: game.game.pointsLevel,
    handbookYear: game.game.handbookYear,
    battleplan: game.battleplan ?? "",
    firstPlayerId: game.game.firstPlayerId,
    scoring,
    seats,
    screenshots: shotRows.map((shot) => ({ kind: shot.kind, url: shot.path })),
    notes: game.game.notes ?? "",
  };
  return {
    input,
    status: game.game.status,
    deleted: game.game.deletedAt !== null,
    gameNumber: game.game.gameNumber,
    battleplanConfidence: game.game.battleplanMatchConfidence,
    keptLists: Object.fromEntries(
      seatRows.flatMap(({ seat, listName, listPoints }) =>
        seat.listId === null
          ? []
          : [[seat.playerId, {
              id: seat.listId,
              name: listName ?? "List",
              points: listPoints ?? 0,
              confidence: seat.listMatchConfidence,
              tactics: tacticRows.filter((t) => t.listId === seat.listId).map((t) => t.tactic),
            }]],
      ),
    ),
  };
}
