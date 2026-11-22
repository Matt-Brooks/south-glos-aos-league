import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../db/schema";
import { loadImport } from "../import/load";
import { readImportSources } from "../import/read-sources";
import { buildImport } from "../import/transform";

/** Migrates and seeds once, so each test file can start from a copy. */
export default async function setup() {
  const dir = join(tmpdir(), `aos-vitest-${process.pid}`);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "seeded.tar");

  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: join(process.cwd(), "drizzle") });
  await loadImport(db, buildImport(readImportSources()));
  const dump = await client.dumpDataDir("none");
  writeFileSync(file, Buffer.from(await dump.arrayBuffer()));
  await client.close();

  process.env.AOS_TEST_DB_SNAPSHOT = file;
  return () => rmSync(dir, { recursive: true, force: true });
}
