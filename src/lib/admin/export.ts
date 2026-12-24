import { getTableColumns, type Table } from "drizzle-orm";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { SECRET_SETTINGS } from "../secret-settings";
import { auditEntityGame, fetchGameLookup, type GameLookup } from "./game-column";

/**
 * Tables left out of every export and backup, on purpose. Login counters are
 * short-lived security state. Planned games hold secret lists and unlock hashes,
 * and become ordinary games once scored. A test fails if a table is in neither place.
 */
export const UNEXPORTED_TABLES = ["login_attempts", "planned_games", "planned_game_seats"];

/** Every table except `UNEXPORTED_TABLES`. */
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
  units: schema.units,
  unit_name_aliases: schema.unitNameAliases,
  unit_stats: schema.unitStats,
  unit_aliases: schema.unitAliases,
  unit_data_versions: schema.unitDataVersions,
  site_settings: schema.siteSettings,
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

/** Tables whose rows belong to a game. Each export adds a `game` column. */
const GAME_COLUMN: Partial<Record<ExportTable, (row: Row, lookup: GameLookup) => string | null>> = {
  games: (row, lookup) => lookup.byGame.get(row.id as number) ?? null,
  game_players: (row, lookup) => lookup.byGame.get(row.gameId as number) ?? null,
  rounds: (row, lookup) => lookup.byGame.get(row.gameId as number) ?? null,
  tactics_scored: (row, lookup) => lookup.byGame.get(row.gameId as number) ?? null,
  screenshots: (row, lookup) => lookup.byGame.get(row.gameId as number) ?? null,
  audit_log: (row, lookup) => auditEntityGame(row.entity as string, lookup),
};

type Row = Record<string, unknown>;

async function exportRows(db: AppDb, name: ExportTable, lookup: GameLookup): Promise<Row[]> {
  const all = (await db.select().from(EXPORT_TABLES[name] as never)) as Row[];
  // Secrets such as the password hash and league code never leave the database.
  const rows = name === "site_settings" ? all.filter((row) => !SECRET_SETTINGS.has(row.key as string)) : all;
  const gameOf = GAME_COLUMN[name];
  return gameOf ? rows.map((row) => ({ game: gameOf(row, lookup), ...row })) : rows;
}

export async function exportTableCsv(db: AppDb, name: ExportTable): Promise<string> {
  const rows = await exportRows(db, name, await fetchGameLookup(db));
  const columns = Object.keys(getTableColumns(EXPORT_TABLES[name]));
  return toCsv(GAME_COLUMN[name] ? ["game", ...columns] : columns, rows);
}

export async function exportAllJson(db: AppDb, now = new Date()) {
  const tables: Record<string, unknown[]> = {};
  const lookup = await fetchGameLookup(db);
  for (const name of Object.keys(EXPORT_TABLES) as ExportTable[]) {
    tables[name] = await exportRows(db, name, lookup);
  }
  return { exportedAt: now.toISOString(), tables };
}
