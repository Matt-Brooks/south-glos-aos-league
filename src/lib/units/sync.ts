import { and, eq, inArray, isNotNull, ne } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "../../db/schema";
import { modeOf } from "../game-scope";
import { buildUnitIndex, resolveUnit, type AliasRow } from "../unit-data/matching";
import { computeFirstSeen, listDebuts } from "./first-seen";
import { baseNameOf, orderNames, planNames, tidyName, unitKey } from "./normalise";

const { factions, gamePlayers, games, listUnits, lists, unitAliases, unitDataVersions, unitNameAliases, unitStats, units } =
  schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface SyncSummary {
  newUnits: string[];
  /** Names joined to a close existing unit, waiting for an admin to check. */
  flagged: { name: string; closest: string }[];
  firstSeen: number;
}

/**
 * Brings units, aliases, hero flags and first appearances in line with the
 * lists and confirmed games. Safe to run any number of times. Never undoes an
 * admin's decision: confirmed aliases, renamed units and manual hero flags stay.
 */
export async function syncUnits<T extends PgQueryResultHKT>(
  input: PgDatabase<T, typeof schema>,
): Promise<SyncSummary> {
  const db = input as unknown as Db;
  const summary: SyncSummary = { newUnits: [], flagged: [], firstSeen: 0 };

  const entries = await db
    .select({
      id: listUnits.id,
      listId: listUnits.listId,
      position: listUnits.position,
      name: listUnits.name,
      unitId: listUnits.unitId,
      kind: listUnits.kind,
      factionId: lists.factionId,
      firstSeen: listUnits.firstSeen,
      firstSeenGameId: listUnits.firstSeenGameId,
      firstSeenNewVariant: listUnits.firstSeenNewVariant,
    })
    .from(listUnits)
    .innerJoin(lists, eq(listUnits.listId, lists.id))
    // A Regiment of Renown's header line is a group, not a unit.
    .where(ne(listUnits.kind, "renown_regiment"));

  const [unitRows, aliasRows] = await Promise.all([
    db.select({ id: units.id, name: units.name }).from(units),
    db.select({ aliasKey: unitNameAliases.aliasKey, unitId: unitNameAliases.unitId }).from(unitNameAliases),
  ]);

  // The faction a unit belongs to: the one that fields it most, not as an ally.
  const factionVotes = new Map<string, Map<number, number>>();
  for (const entry of entries) {
    if (entry.kind !== "unit") continue;
    const key = unitKey(entry.name);
    const votes = factionVotes.get(key) ?? new Map<number, number>();
    votes.set(entry.factionId, (votes.get(entry.factionId) ?? 0) + 1);
    factionVotes.set(key, votes);
  }
  const factionFor = (name: string) =>
    [...(factionVotes.get(unitKey(name)) ?? new Map<number, number>()).entries()].sort(
      (a, b) => b[1] - a[1] || a[0] - b[0],
    )[0]?.[0] ?? null;

  const decisions = planNames(orderNames(entries.map((e) => e.name)), unitRows, aliasRows);
  const ids = new Map<number, number>();
  const realId = (id: number) => (id < 0 ? ids.get(id)! : id);
  for (const decision of decisions) {
    if (decision.kind === "known") continue;
    if (decision.kind === "new") {
      const [created] = await db
        .insert(units)
        .values({ name: decision.name, baseName: baseNameOf(decision.name), factionId: factionFor(decision.name) })
        .returning({ id: units.id });
      ids.set(decision.unitId, created.id);
      await db.insert(unitNameAliases).values({
        aliasKey: unitKey(decision.name),
        aliasName: decision.name,
        unitId: created.id,
        status: "auto",
      });
      summary.newUnits.push(decision.name);
    } else {
      await db.insert(unitNameAliases).values({
        aliasKey: unitKey(decision.name),
        aliasName: decision.name,
        unitId: realId(decision.unitId),
        status: "review",
        reason: `Looks like a typo of "${decision.closest}". Counted as that unit until an admin confirms or separates it.`,
      });
      summary.flagged.push({ name: decision.name, closest: decision.closest });
    }
  }

  // Point every entry at its unit.
  const aliases = await db
    .select({ aliasKey: unitNameAliases.aliasKey, unitId: unitNameAliases.unitId })
    .from(unitNameAliases);
  const unitByKey = new Map(aliases.map((alias) => [alias.aliasKey, alias.unitId]));
  const moves = new Map<number, number[]>();
  for (const entry of entries) {
    const unitId = unitByKey.get(unitKey(tidyName(entry.name))) ?? null;
    if (unitId === null || unitId === entry.unitId) continue;
    moves.set(unitId, [...(moves.get(unitId) ?? []), entry.id]);
    entry.unitId = unitId;
  }
  for (const [unitId, rowIds] of moves) {
    await db.update(listUnits).set({ unitId }).where(inArray(listUnits.id, rowIds));
  }

  await syncHeroes(db);
  summary.firstSeen = await syncFirstSeen(db, entries);
  return summary;
}

/** Uses the unit data's HERO keyword where a unit matches. Manual choices are kept. */
async function syncHeroes(db: Db): Promise<void> {
  const [version] = await db.select({ id: unitDataVersions.id }).from(unitDataVersions).limit(1);
  const rows = await db
    .select({
      id: units.id,
      name: units.name,
      faction: factions.name,
      isHero: units.isHero,
      heroSource: units.heroSource,
    })
    .from(units)
    .leftJoin(factions, eq(units.factionId, factions.id));
  if (!version) {
    // Without unit data, any flag that came from it is no longer known.
    const stale = rows.filter((row) => row.heroSource === "unit_data").map((row) => row.id);
    if (stale.length > 0) {
      await db.update(units).set({ isHero: null, heroSource: null }).where(inArray(units.id, stale));
    }
    return;
  }

  const [stats, aliasRows] = await Promise.all([
    db
      .select({
        id: unitStats.id,
        sourceId: unitStats.sourceId,
        name: unitStats.name,
        faction: unitStats.faction,
        points: unitStats.points,
        pointsByCatalogue: unitStats.pointsByCatalogue,
        keywords: unitStats.keywords,
      })
      .from(unitStats),
    db.select().from(unitAliases),
  ]);
  const index = buildUnitIndex(stats, aliasRows as AliasRow[], null);
  const keywords = new Map(stats.map((unit) => [unit.sourceId, unit.keywords]));

  for (const row of rows) {
    if (row.heroSource === "manual") continue;
    const match = resolveUnit(index, row.name, row.faction);
    const isHero = match ? (keywords.get(match.sourceId) ?? []).includes("HERO") : null;
    const heroSource = isHero === null ? null : "unit_data";
    if (row.isHero !== isHero || row.heroSource !== heroSource) {
      await db.update(units).set({ isHero, heroSource }).where(eq(units.id, row.id));
    }
  }
}

async function syncFirstSeen(
  db: Db,
  entries: {
    id: number;
    listId: number;
    position: number;
    unitId: number | null;
    firstSeen: boolean;
    firstSeenGameId: number | null;
    firstSeenNewVariant: boolean;
  }[],
): Promise<number> {
  const [uses, unitRows] = await Promise.all([
    db
      .select({
        listId: gamePlayers.listId,
        gameId: games.id,
        playedOn: games.playedOn,
        gameNumber: games.gameNumber,
      })
      .from(gamePlayers)
      .innerJoin(games, eq(gamePlayers.gameId, games.id))
      .where(
        and(
          isNotNull(gamePlayers.listId),
          eq(games.status, "confirmed"),
          // isPublicGame, written out so this also runs inside the importer's transaction.
          eq(games.mode, modeOf("aos")),
        ),
      ),
    db.select({ id: units.id, baseName: units.baseName }).from(units),
  ]);
  const deleted = new Set(
    (
      await db
        .select({ id: games.id })
        .from(games)
        .where(isNotNull(games.deletedAt))
    ).map((row) => row.id),
  );
  const debuts = listDebuts(
    uses
      .filter((use) => !deleted.has(use.gameId))
      .map((use) => ({
        listId: use.listId!,
        game: { gameId: use.gameId, playedOn: use.playedOn, gameNumber: use.gameNumber },
      })),
  );
  const baseNames = new Map(unitRows.map((row) => [row.id, row.baseName]));
  const results = computeFirstSeen(
    entries.flatMap((entry) =>
      entry.unitId === null
        ? []
        : [{ ...entry, listUnitId: entry.id, unitId: entry.unitId, baseName: baseNames.get(entry.unitId) ?? null }],
    ),
    debuts,
  );

  for (const entry of entries) {
    const found = results.get(entry.id);
    const next = {
      firstSeen: !!found,
      firstSeenGameId: found?.gameId ?? null,
      firstSeenNewVariant: found?.newVariant ?? false,
    };
    if (
      next.firstSeen !== entry.firstSeen ||
      next.firstSeenGameId !== entry.firstSeenGameId ||
      next.firstSeenNewVariant !== entry.firstSeenNewVariant
    ) {
      await db.update(listUnits).set(next).where(eq(listUnits.id, entry.id));
    }
  }
  return results.size;
}
