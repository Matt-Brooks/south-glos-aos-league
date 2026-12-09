import { NextResponse } from "next/server";
import { withDb } from "@/db";
import { isCronAuthorised, privateBlobStore, pruneBackups, runBackup } from "@/lib/backup";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Called nightly by Vercel Cron, which sends CRON_SECRET as a bearer token. */
export async function GET(request: Request) {
  if (!isCronAuthorised(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }
  const token = process.env.BACKUP_BLOB_READ_WRITE_TOKEN;
  if (!token) {
    console.error("Backup skipped: BACKUP_BLOB_READ_WRITE_TOKEN is not set");
    return NextResponse.json({ error: "Backup storage is not configured" }, { status: 503 });
  }
  const store = privateBlobStore(token);
  try {
    const result = await withDb((db) => runBackup(db, store));
    console.log(`Backup complete: ${result.folder} (${result.files} files)`);
    // Only after a successful backup, so failures never erode older ones.
    let pruned: string[] = [];
    try {
      const removed = await pruneBackups(store);
      pruned = removed.folders;
      if (pruned.length > 0) {
        console.log(`Old backups deleted: ${pruned.join(", ")} (${removed.files} files)`);
      }
    } catch (error) {
      // Today's backup is safe, so a failed clean-up only needs a log line.
      console.error(`Backup clean-up failed: ${error instanceof Error ? error.message : "unknown error"}`);
    }
    return NextResponse.json({ ok: true, folder: result.folder, files: result.files, pruned });
  } catch (error) {

    console.error(`Backup failed: ${error instanceof Error ? error.message : "unknown error"}`);
    return NextResponse.json({ error: "Backup failed" }, { status: 500 });
  }
}
