import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "../db/schema";

/** A private copy of the migrated, seeded league database. */
export function seededPg(): PGlite {
  const file = process.env.AOS_TEST_DB_SNAPSHOT;
  if (!file) throw new Error("The Vitest global setup did not run");
  return new PGlite({ loadDataDir: new Blob([readFileSync(file)]) });
}

export const seededDb = () => drizzle(seededPg(), { schema });
