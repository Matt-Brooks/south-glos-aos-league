import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { matchKey } from "../armies/names";
import { diffUnits } from "./diff";
import { aliasId, syncAliases, type AliasRow, type IndexedUnit } from "./matching";
import { syncUnits } from "../units/sync";
import type {
  SourceVersion,
  UnitChangeSummary,
  UnitDataSource,
  UnitRecord,
} from "./types";

const { factions, listUnits, lists, unitAliases, unitDataVersions, unitStats } =
  schema;

/** An arbitrary constant so only one refresh can write at a time. */
const REFRESH_LOCK = 730_114_221;
/** A much smaller load almost certainly means a broken source. */
const MIN_RETAINED_SHARE = 0.7;

export type RefreshResult =
  | { status: "up-to-date"; commitHash: string }
  | { status: "updated"; commitHash: string; summary: UnitChangeSummary };

function toRecord(row: typeof unitStats.$inferSelect): UnitRecord {
  return {
    sourceId: row.sourceId,
    name: row.name,
    faction: row.faction,
    points: row.points,
    pointsByCatalogue: row.pointsByCatalogue,
    stats: row.stats,
    weapons: row.weapons,
    abilities: row.abilities,
    keywords: row.keywords,
  };
}

const chunks = <T>(rows: T[], size = 100) =>
  Array.from({ length: Math.ceil(rows.length / size) }, (_, i) =>
    rows.slice(i * size, (i + 1) * size),
  );

/**
 * Loads the latest source commit and records what changed. It writes only to
 * the unit tables, so list points can never be affected.
 */
export async function refreshUnitData(
  db: AppDb,
  source: UnitDataSource,
  options: { force?: boolean; now?: Date } = {},
): Promise<RefreshResult> {
  const version: SourceVersion = await source.latest();
  const [latest] = await db
    .select()
    .from(unitDataVersions)
    .orderBy(desc(unitDataVersions.loadedAt), desc(unitDataVersions.id))
    .limit(1);
  if (latest?.commitHash === version.commitHash && !options.force) {
    return { status: "up-to-date", commitHash: version.commitHash };
  }

  const records = await source.load(version);
  if (records.length === 0) throw new Error("Source returned no units");

  const listNames = await db
    .selectDistinct({ faction: factions.name, name: listUnits.name })
    .from(listUnits)
    .innerJoin(lists, eq(listUnits.listId, lists.id))
    .innerJoin(factions, eq(lists.factionId, factions.id))
    .where(and(isNotNull(listUnits.name), sql`${listUnits.kind} <> 'renown_regiment'`));

  const summary = await db.transaction(async (tx) => {
    const lock = (await tx.execute(
      sql`select pg_try_advisory_xact_lock(${REFRESH_LOCK}) as locked`,
    )) as unknown as { rows: { locked: boolean }[] };
    if (!lock.rows[0]?.locked) throw new Error("A refresh is already running");

    const existingRows = await tx.select().from(unitStats);
    const before = existingRows.map(toRecord);
    if (before.length > 0 && records.length < before.length * MIN_RETAINED_SHARE) {
      throw new Error(
        `Source has ${records.length} units, down from ${before.length}. Nothing was changed.`,
      );
    }

    const diff = diffUnits(before, records);
    const incoming = new Set(records.map((record) => record.sourceId));
    const removedIds = before
      .filter((unit) => !incoming.has(unit.sourceId))
      .map((unit) => unit.sourceId);
    if (removedIds.length > 0) {
      await tx.delete(unitStats).where(inArray(unitStats.sourceId, removedIds));
    }

    for (const batch of chunks(records)) {
      await tx
        .insert(unitStats)
        .values(
          batch.map((record) => ({
            ...record,
            unitKey: matchKey(record.name),
            sourceUrl: version.url,
            sourceCommit: version.commitHash,
            sourceCommitDate: new Date(version.commitDate),
            licence: version.licence,
          })),
        )
        .onConflictDoUpdate({
          target: unitStats.sourceId,
          set: {
            unitKey: sql`excluded.unit_key`,
            name: sql`excluded.name`,
            faction: sql`excluded.faction`,
            points: sql`excluded.points`,
            pointsByCatalogue: sql`excluded.points_by_catalogue`,
            stats: sql`excluded.stats`,
            weapons: sql`excluded.weapons`,
            abilities: sql`excluded.abilities`,
            keywords: sql`excluded.keywords`,
            sourceUrl: sql`excluded.source_url`,
            sourceCommit: sql`excluded.source_commit`,
            sourceCommitDate: sql`excluded.source_commit_date`,
            licence: sql`excluded.licence`,
          },
        });
    }

    const unitRows = await tx
      .select({
        id: unitStats.id,
        sourceId: unitStats.sourceId,
        name: unitStats.name,
        faction: unitStats.faction,
        points: unitStats.points,
        pointsByCatalogue: unitStats.pointsByCatalogue,
      })
      .from(unitStats);
    const aliasRows = await tx.select().from(unitAliases);
    const sync = syncAliases(
      listNames,
      unitRows as IndexedUnit[],
      aliasRows as AliasRow[],
    );

    for (const row of aliasRows) {
      if (sync.removeIds.includes(aliasId(row.faction, row.aliasKey))) {
        await tx.delete(unitAliases).where(eq(unitAliases.id, row.id));
      }
    }
    for (const batch of chunks(sync.upserts)) {
      await tx
        .insert(unitAliases)
        .values(batch)
        .onConflictDoUpdate({
          target: [unitAliases.faction, unitAliases.aliasKey],
          set: {
            aliasName: sql`excluded.alias_name`,
            targetSourceId: sql`excluded.target_source_id`,
            status: sql`excluded.status`,
            closestSourceId: sql`excluded.closest_source_id`,
            closestName: sql`excluded.closest_name`,
          },
        });
    }

    const isBaseline = before.length === 0;
    const result: UnitChangeSummary = {
      baseline: isBaseline,
      totalUnits: records.length,
      // Every unit is "added" on the first load, so the log stays readable.
      added: isBaseline ? [] : diff.added,
      removed: diff.removed,
      renamed: diff.renamed,
      pointsChanged: diff.pointsChanged,
      statsChanged: diff.statsChanged,
      staleAliases: sync.stale,
      unmatchedNames: sync.unmatchedNames,
      licenceChanged:
        latest && latest.licence !== version.licence
          ? { from: latest.licence, to: version.licence }
          : null,
    };
    await tx.insert(unitDataVersions).values({
      commitHash: version.commitHash,
      commitDate: new Date(version.commitDate),
      loadedAt: options.now ?? new Date(),
      sourceUrl: version.url,
      licence: version.licence,
      changeSummary: result,
    });
    // Hero flags for list units come from this data's HERO keyword.
    await syncUnits(tx);
    return result;
  });

  return { status: "updated", commitHash: version.commitHash, summary };
}
