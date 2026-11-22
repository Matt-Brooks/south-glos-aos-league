import { createHash, timingSafeEqual } from "node:crypto";
import { put } from "@vercel/blob";
import type { AppDb } from "../db";
import { EXPORT_TABLES, exportAllJson, exportTableCsv, type ExportTable } from "./admin/export";

export interface BackupStore {
  put(pathname: string, body: string, contentType: string): Promise<void>;
}

export interface BackupResult {
  folder: string;
  files: number;
  rows: Record<string, number>;
}

const sha256 = (value: string) => createHash("sha256").update(value).digest();

/** Fails closed when no secret is configured. */
export function isCronAuthorised(
  header: string | null,
  secret: string | undefined,
): boolean {
  if (!secret || !header) return false;
  return timingSafeEqual(sha256(header), sha256(`Bearer ${secret}`));
}

/** Backups hold everything, so they only ever go to a private store. */
export function privateBlobStore(token: string): BackupStore {
  return {
    async put(pathname, body, contentType) {
      await put(pathname, body, {
        access: "private",
        token,
        contentType,
        addRandomSuffix: false,
        allowOverwrite: true,
      });
    },
  };
}

/**
 * Writes one JSON file, a CSV per table, then a manifest. A dated folder with
 * no manifest.json is an incomplete backup. Re-running a day replaces it.
 */
export async function runBackup(
  db: AppDb,
  store: BackupStore,
  now = new Date(),
): Promise<BackupResult> {
  const folder = `backups/${now.toISOString().slice(0, 10)}`;
  const all = await exportAllJson(db, now);
  await store.put(`${folder}/all.json`, JSON.stringify(all), "application/json");

  const names = Object.keys(EXPORT_TABLES) as ExportTable[];
  for (const name of names) {
    await store.put(`${folder}/${name}.csv`, await exportTableCsv(db, name), "text/csv");
  }

  const rows = Object.fromEntries(names.map((name) => [name, all.tables[name].length]));
  await store.put(
    `${folder}/manifest.json`,
    JSON.stringify({ exportedAt: all.exportedAt, rows }, null, 2),
    "application/json",
  );
  return { folder, files: names.length + 2, rows };
}
