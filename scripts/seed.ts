import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool, neonConfig } from "@neondatabase/serverless";
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "../src/db/schema";
import { loadImport } from "../src/import/load";
import { formatSummary, hasErrors } from "../src/import/report";
import { buildImport } from "../src/import/transform";
import type { RawBgStats, RawMatchedGame } from "../src/import/types";

config({ path: ".env.local", quiet: true });

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const dataDir = join(process.cwd(), "data");

  const data = buildImport({
    csvText: readFileSync(join(dataDir, "AoS_plays_with_lists.csv"), "utf8"),
    matched: readJson<RawMatchedGame[]>(join(dataDir, "AoS_lists_matched.json")),
    bgStats: readJson<RawBgStats>(join(dataDir, "BGStatsExport.json")),
  });

  console.log(formatSummary(data));

  if (hasErrors(data)) {
    console.error("\nValidation failed. Nothing was written.");
    process.exitCode = 1;
    return;
  }
  if (dryRun) {
    console.log("\nDry run. Nothing was written.");
    return;
  }

  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("\nDATABASE_URL is not set. Nothing was written.");
    process.exitCode = 1;
    return;
  }

  // The HTTP driver has no interactive transactions, so the seed uses a pool.
  neonConfig.webSocketConstructor = WebSocket;
  const pool = new Pool({ connectionString: url });
  try {
    await loadImport(drizzle(pool, { schema }), data);
    console.log("\nImport complete.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
