import { createHash, timingSafeEqual } from "node:crypto";
import { del, list, put } from "@vercel/blob";
import type { AppDb } from "../db";
import { EXPORT_TABLES, exportAllJson, exportTableCsv, type ExportTable } from "./admin/export";

export interface BackupStore {
  put(pathname: string, body: string, contentType: string): Promise<void>;
}

/** Lists and deletes old backups. Kept apart from BackupStore, which only writes. */
export interface BackupPruneStore {
  list(prefix: string): Promise<{ pathname: string; url: string }[]>;
  delete(urls: string[]): Promise<void>;
}

/** Nightly backups older than this many days are deleted after a successful backup. */
export const BACKUP_RETENTION_DAYS = 60;

export interface PruneResult {
  /** Dated folders deleted, oldest first. */
  folders: string[];
  files: number;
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
export function privateBlobStore(token: string): BackupStore & BackupPruneStore {
  return {
    async list(prefix) {
      const found: { pathname: string; url: string }[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({ prefix, cursor, token, limit: 1000 });
        found.push(...page.blobs.map(({ pathname, url }) => ({ pathname, url })));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return found;
    },
    async delete(urls) {
      // Deleted in batches so one request never carries too many files.
      for (let start = 0; start < urls.length; start += 100) {
        await del(urls.slice(start, start + 100), { token });
      }
    },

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

const BACKUP_FOLDER = /^backups\/(\d{4}-\d{2}-\d{2})\//;

/**
 * Deletes dated backup folders older than `keepDays`, so the last 60 days
 * are kept. Only files inside backups/YYYY-MM-DD/ are ever touched, and the
 * newest complete backup (one with a manifest) is always kept, whatever its age.
 * Run it only after a backup has succeeded, so failing backups never erode
 * the ones already there.
 */
export async function pruneBackups(
  store: BackupPruneStore,
  now = new Date(),
  keepDays = BACKUP_RETENTION_DAYS,
): Promise<PruneResult> {
  const cutoff = new Date(now.getTime() - keepDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const byFolder = new Map<string, { urls: string[]; complete: boolean }>();
  for (const blob of await store.list("backups/")) {
    const date = BACKUP_FOLDER.exec(blob.pathname)?.[1];
    if (!date) continue;
    const folder = byFolder.get(date) ?? { urls: [], complete: false };
    folder.urls.push(blob.url);
    if (blob.pathname === `backups/${date}/manifest.json`) folder.complete = true;
    byFolder.set(date, folder);
  }

  const newestComplete = [...byFolder.entries()]
    .filter(([, folder]) => folder.complete)
    .map(([date]) => date)
    .sort()
    .at(-1);
  const expired = [...byFolder.keys()]
    .filter((date) => date <= cutoff && date !== newestComplete)
    .sort();
  const urls = expired.flatMap((date) => byFolder.get(date)!.urls);
  if (urls.length > 0) await store.delete(urls);
  return { folders: expired.map((date) => `backups/${date}`), files: urls.length };
}
