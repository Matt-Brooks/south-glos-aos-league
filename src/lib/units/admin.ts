import { and, asc, eq, ne } from "drizzle-orm";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { AdminInputError } from "../admin/game-store";
import { baseNameOf, tidyName, unitKey } from "./normalise";
import { syncUnits } from "./sync";

const { auditLog, factions, listUnits, unitNameAliases, units } = schema;
type Tx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];

async function audit(tx: Tx, who: string, action: string, entity: string, before: unknown, after: unknown) {
  await tx.insert(auditLog).values({ who, action, entity, before, after });
}

async function aliasRow(tx: Tx, aliasId: number) {
  const [alias] = await tx.select().from(unitNameAliases).where(eq(unitNameAliases.id, aliasId)).for("update");
  if (!alias) throw new AdminInputError(["That name no longer exists."]);
  return alias;
}

async function unitRow(tx: Tx, unitId: number) {
  const [unit] = await tx.select().from(units).where(eq(units.id, unitId)).for("update");
  if (!unit) throw new AdminInputError(["That unit no longer exists."]);
  return unit;
}

/** Removes a unit nothing points at any more. Its entries are reassigned by the sync. */
async function dropIfEmpty(tx: Tx, unitId: number) {
  const [left] = await tx
    .select({ id: unitNameAliases.id })
    .from(unitNameAliases)
    .where(eq(unitNameAliases.unitId, unitId))
    .limit(1);
  if (!left) await tx.delete(units).where(eq(units.id, unitId));
}

/** Agrees that a flagged spelling is the unit it was joined to. */
export async function confirmUnitAlias(db: AppDb, aliasId: number, who: string): Promise<void> {
  await db.transaction(async (tx) => {
    const alias = await aliasRow(tx, aliasId);
    await tx.update(unitNameAliases).set({ status: "confirmed", reason: null }).where(eq(unitNameAliases.id, aliasId));
    await audit(tx, who, "confirm_unit_name", `unit_name:${aliasId}`, { status: alias.status }, { status: "confirmed" });
  });
}

/** Points a spelling at another unit, such as a typo joined to the wrong one. */
export async function moveUnitAlias(db: AppDb, aliasId: number, unitId: number, who: string): Promise<void> {
  await db.transaction(async (tx) => {
    const alias = await aliasRow(tx, aliasId);
    await unitRow(tx, unitId);
    await tx
      .update(unitNameAliases)
      .set({ unitId, status: "confirmed", reason: null })
      .where(eq(unitNameAliases.id, aliasId));
    await dropIfEmpty(tx, alias.unitId);
    await audit(tx, who, "move_unit_name", `unit_name:${aliasId}`, { unitId: alias.unitId }, { unitId });
    await syncUnits(tx);
  });
}

/** Makes a spelling its own unit, for a name that only looked like a typo. */
export async function splitUnitAlias(db: AppDb, aliasId: number, who: string): Promise<void> {
  await db.transaction(async (tx) => {
    const alias = await aliasRow(tx, aliasId);
    const [taken] = await tx.select({ id: units.id }).from(units).where(eq(units.name, alias.aliasName));
    if (taken) throw new AdminInputError([`A unit called "${alias.aliasName}" already exists. Move the name to it instead.`]);
    const [owner] = await tx.select({ factionId: units.factionId }).from(units).where(eq(units.id, alias.unitId));
    const [created] = await tx
      .insert(units)
      .values({ name: alias.aliasName, baseName: baseNameOf(alias.aliasName), factionId: owner?.factionId ?? null })
      .returning({ id: units.id });
    await tx
      .update(unitNameAliases)
      .set({ unitId: created.id, status: "confirmed", reason: null })
      .where(eq(unitNameAliases.id, aliasId));
    await dropIfEmpty(tx, alias.unitId);
    await audit(tx, who, "split_unit_name", `unit_name:${aliasId}`, { unitId: alias.unitId }, { unitId: created.id });
    await syncUnits(tx);
  });
}

/** Renames a unit. The new spelling also becomes one of its names. */
export async function renameUnit(db: AppDb, unitId: number, rawName: string, who: string): Promise<void> {
  const name = tidyName(rawName);
  if (name.length === 0 || name.length > 200) throw new AdminInputError(["Enter a unit name."]);
  await db.transaction(async (tx) => {
    const unit = await unitRow(tx, unitId);
    const [clash] = await tx
      .select({ unitId: unitNameAliases.unitId })
      .from(unitNameAliases)
      .where(and(eq(unitNameAliases.aliasKey, unitKey(name)), ne(unitNameAliases.unitId, unitId)));
    const [nameClash] = await tx.select({ id: units.id }).from(units).where(and(eq(units.name, name), ne(units.id, unitId)));
    if (clash || nameClash) throw new AdminInputError([`"${name}" is already another unit. Merge the two instead.`]);
    await tx.update(units).set({ name, baseName: baseNameOf(name) }).where(eq(units.id, unitId));
    await tx
      .insert(unitNameAliases)
      .values({ aliasKey: unitKey(name), aliasName: name, unitId, status: "confirmed" })
      .onConflictDoNothing({ target: unitNameAliases.aliasKey });
    await audit(tx, who, "rename_unit", `unit:${unitId}`, { name: unit.name }, { name });
    await syncUnits(tx);
  });
}

/** Folds one unit into another. Every spelling of the first now counts as the second. */
export async function mergeUnits(db: AppDb, fromId: number, intoId: number, who: string): Promise<void> {
  if (fromId === intoId) throw new AdminInputError(["Choose a different unit to merge into."]);
  await db.transaction(async (tx) => {
    const from = await unitRow(tx, fromId);
    const into = await unitRow(tx, intoId);
    await tx
      .update(unitNameAliases)
      .set({ unitId: intoId, status: "confirmed", reason: null })
      .where(eq(unitNameAliases.unitId, fromId));
    await tx.update(listUnits).set({ unitId: intoId }).where(eq(listUnits.unitId, fromId));
    await tx.delete(units).where(eq(units.id, fromId));
    await audit(tx, who, "merge_units", `unit:${intoId}`, { merged: from.name }, { into: into.name });
    await syncUnits(tx);
  });
}

/** Sets hero flags by hand. Null clears a flag back to unknown. Manual flags win over unit data. */
export async function setUnitHeroes(
  db: AppDb,
  values: Map<number, boolean | null>,
  who: string,
): Promise<number> {
  return db.transaction(async (tx) => {
    let changed = 0;
    for (const [unitId, isHero] of values) {
      const unit = await unitRow(tx, unitId);
      // Unchanged values are skipped, so saving the form never freezes a unit data flag.
      if (unit.isHero === isHero) continue;
      await tx
        .update(units)
        .set({ isHero, heroSource: isHero === null ? null : "manual" })
        .where(eq(units.id, unitId));
      await audit(tx, who, "set_unit_hero", `unit:${unitId}`, { isHero: unit.isHero, heroSource: unit.heroSource }, { isHero });
      changed++;
    }
    // A cleared flag can be filled from unit data again.
    if (changed > 0) await syncUnits(tx);
    return changed;
  });
}

export interface AdminUnit {
  id: number;
  name: string;
  faction: string | null;
  baseName: string | null;
  isHero: boolean | null;
  heroSource: "unit_data" | "manual" | null;
  /** Entries in any list. */
  entries: number;
  /** A general or carries an enhancement somewhere, which suggests a hero. */
  suggestHero: boolean;
  aliases: { id: number; name: string; status: "auto" | "review" | "confirmed"; reason: string | null }[];
}

export async function fetchAdminUnits(db: AppDb): Promise<AdminUnit[]> {
  const [unitRows, aliasRows, entryRows, enhancedRows] = await Promise.all([
    db
      .select({
        id: units.id,
        name: units.name,
        faction: factions.name,
        baseName: units.baseName,
        isHero: units.isHero,
        heroSource: units.heroSource,
      })
      .from(units)
      .leftJoin(factions, eq(units.factionId, factions.id))
      .orderBy(asc(units.name)),
    db.select().from(unitNameAliases).orderBy(asc(unitNameAliases.aliasName)),
    db.select({ unitId: listUnits.unitId, isGeneral: listUnits.isGeneral }).from(listUnits),
    db
      .selectDistinct({ unitId: listUnits.unitId })
      .from(listUnits)
      .innerJoin(schema.unitEnhancements, eq(schema.unitEnhancements.listUnitId, listUnits.id)),
  ]);
  const enhanced = new Set(enhancedRows.map((row) => row.unitId));
  return unitRows.map((unit) => {
    const entries = entryRows.filter((row) => row.unitId === unit.id);
    return {
      ...unit,
      entries: entries.length,
      suggestHero: entries.some((row) => row.isGeneral) || enhanced.has(unit.id),
      aliases: aliasRows
        .filter((alias) => alias.unitId === unit.id)
        .map((alias) => ({ id: alias.id, name: alias.aliasName, status: alias.status, reason: alias.reason })),
    };
  });
}
