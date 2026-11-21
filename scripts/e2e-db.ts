import { rmSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { AppDb } from "../src/db";
import * as schema from "../src/db/schema";
import { loadImport } from "../src/import/load";
import { readImportSources } from "../src/import/read-sources";
import { buildImport } from "../src/import/transform";
import { refreshUnitData } from "../src/lib/unit-data/refresh";
import { createFixtureSource } from "../src/lib/unit-data/sources/fixture";

/** Builds a fresh local database from data/ for the browser tests. */
async function main() {
  const dataDir = process.env.PGLITE_DATA_DIR;
  if (!dataDir) throw new Error("PGLITE_DATA_DIR is not set");

  rmSync(dataDir, { recursive: true, force: true });
  const client = new PGlite(dataDir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: join(process.cwd(), "drizzle") });
  await loadImport(db, buildImport(readImportSources()));
  await refreshUnitData(db as unknown as AppDb, createFixtureSource("a"));
  await client.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
