import { asc, desc, eq, inArray } from "drizzle-orm";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import {
  buildUnitIndex,
  emptyUnitIndex,
  type AliasRow,
  type UnitIndex,
} from "./matching";
import type { UnitAbility, UnitCoreStats, UnitWeapon } from "./types";
import { syncUnits } from "../units/sync";

const { unitAliases, unitDataVersions, unitStats } = schema;

/** True when the unit tables haven't been migrated yet. */
function isMissingTable(error: unknown): boolean {
  const found = error as { code?: string; cause?: { code?: string } };
  return found?.code === "42P01" || found?.cause?.code === "42P01";
}

/** A light index for matching names. Failure means no cards, never an error. */
export async function fetchUnitIndex(db: AppDb): Promise<UnitIndex> {
  try {
    const [units, aliases, versions] = await Promise.all([
      db
        .select({
          id: unitStats.id,
          sourceId: unitStats.sourceId,
          name: unitStats.name,
          faction: unitStats.faction,
          points: unitStats.points,
          pointsByCatalogue: unitStats.pointsByCatalogue,
        })
        .from(unitStats),
      db.select().from(unitAliases),
      db
        .select()
        .from(unitDataVersions)
        .orderBy(desc(unitDataVersions.loadedAt), desc(unitDataVersions.id))
        .limit(1),
    ]);
    const version = versions[0];
    if (!version) return emptyUnitIndex();
    return buildUnitIndex(units, aliases as AliasRow[], {
      commitHash: version.commitHash,
      commitDate: version.commitDate.toISOString(),
      sourceUrl: version.sourceUrl,
      licence: version.licence,
    });
  } catch (error) {
    if (isMissingTable(error)) return emptyUnitIndex();
    console.error("Unit data unavailable");
    return emptyUnitIndex();
  }
}

export interface UnitCardData {
  id: number;
  name: string;
  faction: string;
  stats: UnitCoreStats;
  weapons: UnitWeapon[];
  abilities: UnitAbility[];
  keywords: string[];
}

export async function fetchUnitCard(
  db: AppDb,
  id: number,
): Promise<UnitCardData | null> {
  const [row] = await db
    .select({
      id: unitStats.id,
      name: unitStats.name,
      faction: unitStats.faction,
      stats: unitStats.stats,
      weapons: unitStats.weapons,
      abilities: unitStats.abilities,
      keywords: unitStats.keywords,
    })
    .from(unitStats)
    .where(eq(unitStats.id, id))
    .limit(1);
  return row ?? null;
}

export async function fetchUnitAdmin(db: AppDb) {
  try {
    const [latest] = await db
      .select()
      .from(unitDataVersions)
      .orderBy(desc(unitDataVersions.loadedAt), desc(unitDataVersions.id))
      .limit(1);
    const review = await db
      .select()
      .from(unitAliases)
      .where(inArray(unitAliases.status, ["unmatched", "stale"]))
      .orderBy(asc(unitAliases.faction), asc(unitAliases.aliasName));
    const unitNames =
      review.length === 0
        ? []
        : await db
            .select({ sourceId: unitStats.sourceId, name: unitStats.name, faction: unitStats.faction })
            .from(unitStats)
            .orderBy(asc(unitStats.name));
    return { available: true as const, latest: latest ?? null, review, unitNames };
  } catch (error) {
    if (!isMissingTable(error)) console.error("Unit admin data unavailable");
    return { available: false as const, latest: null, review: [], unitNames: [] };
  }
}

/** Points an alias at a unit, after a person has reviewed it. */
export async function confirmAlias(
  db: AppDb,
  aliasRowId: number,
  targetSourceId: string,
  who: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [alias] = await tx
      .select()
      .from(unitAliases)
      .where(eq(unitAliases.id, aliasRowId))
      .for("update");
    if (!alias) throw new Error("Alias not found");
    const [target] = await tx
      .select({ sourceId: unitStats.sourceId, name: unitStats.name })
      .from(unitStats)
      .where(eq(unitStats.sourceId, targetSourceId));
    if (!target) throw new Error("Unit not found");
    await tx
      .update(unitAliases)
      .set({
        targetSourceId: target.sourceId,
        status: "confirmed",
        closestSourceId: target.sourceId,
        closestName: target.name,
      })
      .where(eq(unitAliases.id, alias.id));
    await tx.insert(schema.auditLog).values({
      who,
      action: "confirm_unit_alias",
      entity: `unit_alias:${alias.id}`,
      before: { targetSourceId: alias.targetSourceId, status: alias.status },
      after: { targetSourceId: target.sourceId, status: "confirmed" },
    });
    // The match decides a list unit's HERO keyword.
    await syncUnits(tx);
  });
}
