import { getTableColumns, type Table } from "drizzle-orm";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";

/** Everything except login counters, which are short-lived security state. */
export const EXPORT_TABLES = {
  players: schema.players,
  factions: schema.factions,
  faction_releases: schema.factionReleases,
  handbooks: schema.handbooks,
  battleplans: schema.battleplans,
  battle_tactic_cards: schema.battleTacticCards,
  battle_tactics: schema.battleTactics,
  lists: schema.lists,
  list_units: schema.listUnits,
  unit_enhancements: schema.unitEnhancements,
  list_tactics: schema.listTactics,
  games: schema.games,
  game_players: schema.gamePlayers,
  rounds: schema.rounds,
  tactics_scored: schema.tacticsScored,
  screenshots: schema.screenshots,
  unit_stats: schema.unitStats,
  unit_aliases: schema.unitAliases,
  unit_data_versions: schema.unitDataVersions,
  audit_log: schema.auditLog,
} satisfies Record<string, Table>;

export type ExportTable = keyof typeof EXPORT_TABLES;

export const isExportTable = (name: string): name is ExportTable =>
  Object.prototype.hasOwnProperty.call(EXPORT_TABLES, name);

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text =
    value instanceof Date
      ? value.toISOString()
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
  // Stops a spreadsheet running pasted text such as =HYPERLINK(...) as a formula.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(columns: string[], rows: Record<string, unknown>[]): string {
  const lines = [columns.map(csvCell).join(",")];
  for (const row of rows) lines.push(columns.map((column) => csvCell(row[column])).join(","));
  return `${lines.join("\r\n")}\r\n`;
}

export async function exportTableCsv(db: AppDb, name: ExportTable): Promise<string> {
  const table = EXPORT_TABLES[name];
  const rows = (await db.select().from(table as never)) as Record<string, unknown>[];
  return toCsv(Object.keys(getTableColumns(table)), rows);
}

export async function exportAllJson(db: AppDb, now = new Date()) {
  const tables: Record<string, unknown[]> = {};
  for (const name of Object.keys(EXPORT_TABLES) as ExportTable[]) {
    tables[name] = await db.select().from(EXPORT_TABLES[name] as never);
  }
  return { exportedAt: now.toISOString(), tables };
}
