import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type AppDb = PgDatabase<PgQueryResultHKT, typeof schema>;

const localDbStore = globalThis as { __localDb?: Promise<AppDb> };

/** A file-backed Postgres for browser tests. Never used in production. */
async function openLocalDb(dataDir: string): Promise<AppDb> {
  const [{ PGlite }, { drizzle: drizzleLocal }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
  ]);
  return drizzleLocal(new PGlite(dataDir), { schema }) as unknown as AppDb;
}

/**
 * Runs work with a database connection, closing it afterwards. A pool is used
 * because the Neon HTTP driver cannot run the transactions writes rely on.
 */
export async function withDb<T>(work: (db: AppDb) => Promise<T>): Promise<T> {
  const localDir = process.env.PGLITE_DATA_DIR;
  if (localDir && process.env.NODE_ENV !== "production") {
    localDbStore.__localDb ??= openLocalDb(localDir);
    return work(await localDbStore.__localDb);
  }

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  neonConfig.webSocketConstructor = WebSocket;
  const pool = new Pool({ connectionString: url });
  try {
    return await work(drizzle(pool, { schema }) as unknown as AppDb);
  } finally {
    await pool.end();
  }
}
