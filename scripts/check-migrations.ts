import { readFileSync } from "node:fs";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";
import {
  pendingMessage,
  pendingMigrations,
  shouldCheckMigrations,
  type JournalEntry,
} from "../src/lib/deploy/migrations";

/**
 * Runs before `next build`. A production build stops if the live database
 * hasn't applied every migration in drizzle/, so new code never goes live
 * against an old schema. Other builds skip the check.
 */
async function main() {
  if (!shouldCheckMigrations(process.env)) {
    console.log("Migration check: skipped, not a production build.");
    return;
  }
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) {
    console.warn("Migration check: skipped, because DATABASE_URL isn't available to the build.");
    return;
  }

  const { entries } = JSON.parse(readFileSync(join(process.cwd(), "drizzle/meta/_journal.json"), "utf8")) as {
    entries: JournalEntry[];
  };
  const sql = neon(url);
  let lastAppliedAt: number | null = null;
  try {
    const [row] = (await sql`select max(created_at)::text as last from drizzle.__drizzle_migrations`) as {
      last: string | null;
    }[];
    lastAppliedAt = row?.last ? Number(row.last) : null;
  } catch (error) {
    // No migrations table means nothing has been applied.
    if (!/does not exist/.test(error instanceof Error ? error.message : "")) throw error;
  }

  const pending = pendingMigrations(entries, lastAppliedAt);
  if (pending.length > 0) {
    console.error(`\n${pendingMessage(pending)}\n`);
    process.exit(1);
  }
  console.log(`Migration check: the live database has all ${entries.length} migrations.`);
}

main().catch((error) => {
  console.error(`Migration check failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
