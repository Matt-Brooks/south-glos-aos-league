import { asc, count, eq, ne } from "drizzle-orm";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { ambiguityReason, tidyName, unitKey } from "./normalise";

const { factions, listUnits, unitNameAliases, units } = schema;

export interface NormalisationReport {
  units: number;
  /** List entries with no unit yet, such as after a migration before a sync. */
  unmatched: number;
  /** Spellings that differ only by case, spacing or apostrophes, merged automatically. */
  merged: { unit: string; spellings: string[] }[];
  /** Likely typos joined to a close name, waiting for an admin. */
  review: { aliasId: number; name: string; unit: string; reason: string | null }[];
  /** Names an admin has confirmed or moved. */
  confirmed: { name: string; unit: string }[];
  /** Different units with close names, kept separate. */
  ambiguous: { a: string; b: string; reason: string }[];
  /** Units whose hero status isn't known yet. */
  unclassified: string[];
}

export async function buildNormalisationReport(db: AppDb): Promise<NormalisationReport> {
  const [unitRows, aliasRows, entryRows] = await Promise.all([
    db
      .select({ id: units.id, name: units.name, faction: factions.name, isHero: units.isHero })
      .from(units)
      .leftJoin(factions, eq(units.factionId, factions.id))
      .orderBy(asc(units.name)),
    db
      .select({
        id: unitNameAliases.id,
        aliasName: unitNameAliases.aliasName,
        unitId: unitNameAliases.unitId,
        status: unitNameAliases.status,
        reason: unitNameAliases.reason,
      })
      .from(unitNameAliases)
      .orderBy(asc(unitNameAliases.aliasName)),
    db
      .select({ name: listUnits.name, unitId: listUnits.unitId })
      .from(listUnits)
      .where(ne(listUnits.kind, "renown_regiment")),
  ]);
  const nameOf = new Map(unitRows.map((unit) => [unit.id, unit.name]));
  const used = new Set(entryRows.flatMap((row) => (row.unitId === null ? [] : [row.unitId])));
  const live = unitRows.filter((unit) => used.has(unit.id));

  const spellings = new Map<number, Set<string>>();
  for (const row of entryRows) {
    if (row.unitId === null) continue;
    spellings.set(row.unitId, (spellings.get(row.unitId) ?? new Set()).add(tidyName(row.name)));
  }
  const merged = [...spellings.entries()]
    .map(([unitId, names]) => ({
      unit: nameOf.get(unitId) ?? "",
      // Only spellings with the same key. Typos are listed under review instead.
      spellings: [...names].filter((name) => unitKey(name) === unitKey(nameOf.get(unitId) ?? "")),
    }))
    .filter((row) => row.spellings.length > 1)
    .sort((a, b) => a.unit.localeCompare(b.unit));

  const ambiguous: NormalisationReport["ambiguous"] = [];
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const reason = ambiguityReason(live[i].name, live[j].name);
      if (reason) ambiguous.push({ a: live[i].name, b: live[j].name, reason });
    }
  }

  return {
    units: live.length,
    unmatched: entryRows.filter((row) => row.unitId === null).length,
    merged,
    review: aliasRows
      .filter((alias) => alias.status === "review")
      .map((alias) => ({
        aliasId: alias.id,
        name: alias.aliasName,
        unit: nameOf.get(alias.unitId) ?? "",
        reason: alias.reason,
      })),
    confirmed: aliasRows
      .filter((alias) => alias.status === "confirmed")
      .map((alias) => ({ name: alias.aliasName, unit: nameOf.get(alias.unitId) ?? "" })),
    ambiguous,
    unclassified: live.filter((unit) => unit.isHero === null).map((unit) => unit.name),
  };
}

export interface UnitMatchCount {
  entries: number;
  unmatched: number;
}

/** How many list entries have a unit. A Regiment of Renown's header line is a group, not a unit. */
export async function countUnitMatches(db: AppDb): Promise<UnitMatchCount> {
  const [row] = await db
    .select({ entries: count(), matched: count(listUnits.unitId) })
    .from(listUnits)
    .where(ne(listUnits.kind, "renown_regiment"));
  const entries = Number(row?.entries ?? 0);
  return { entries, unmatched: entries - Number(row?.matched ?? 0) };
}

/** One line for the command line, saying what to do when entries have no unit. */
export function formatUnitMatches({ entries, unmatched }: UnitMatchCount): string {
  const line = `Units matched for ${entries - unmatched} of ${entries} list entries.`;
  return unmatched === 0 ? line : `${line} Run pnpm units:sync to match the other ${unmatched}.`;
}

/** The report as plain text, for the command line. */
export function formatNormalisationReport(report: NormalisationReport): string {
  const section = (title: string, lines: string[]) =>
    [`${title} (${lines.length})`, ...(lines.length === 0 ? ["  None"] : lines.map((line) => `  ${line}`))].join("\n");
  return [
    `Units: ${report.units}`,
    `List entries with no unit: ${report.unmatched}`,
    section(
      "Merged automatically (case, spacing or apostrophes only)",
      report.merged.map((row) => `${row.unit}: ${row.spellings.join(" | ")}`),
    ),
    section(
      "Waiting for review (likely typos)",
      report.review.map((row) => `"${row.name}" counted as "${row.unit}"`),
    ),
    section("Confirmed by an admin", report.confirmed.map((row) => `"${row.name}" is "${row.unit}"`)),
    section(
      "Close names kept as separate units",
      report.ambiguous.map((row) => `"${row.a}" and "${row.b}": ${row.reason}`),
    ),
    section("Hero status not known", report.unclassified),
  ].join("\n\n");
}
