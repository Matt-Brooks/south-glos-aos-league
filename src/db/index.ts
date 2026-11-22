import { Pool, neonConfig } from "@neondatabase/serverless";
import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/neon-serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type AppDb = PgDatabase<PgQueryResultHKT, typeof schema>;

const store = globalThis as {
  __localDb?: Promise<AppDb>;
  __neon?: { pool: Pool; db: AppDb };
};

/**
 * The file-backed test database is only reachable from a dev server, or from
 * a local production build that opts in. It can never run on Vercel.
 */
export function usesLocalDb(env: Record<string, string | undefined> = process.env): boolean {
  if (!env.PGLITE_DATA_DIR || env.VERCEL) return false;
  return env.NODE_ENV !== "production" || env.E2E_LOCAL_DB === "1";
}

async function openLocalDb(dataDir: string): Promise<AppDb> {
  // Variable names keep this test-only package out of every deployed function.
  const pgliteModule = "@electric-sql/pglite";
  const drizzleModule = "drizzle-orm/pglite";
  const [{ PGlite }, { drizzle: drizzleLocal }] = (await Promise.all([
    import(/* turbopackIgnore: true */ /* webpackIgnore: true */ pgliteModule),
    import(/* turbopackIgnore: true */ /* webpackIgnore: true */ drizzleModule),
  ])) as [typeof import("@electric-sql/pglite"), typeof import("drizzle-orm/pglite")];
  return drizzleLocal(new PGlite(dataDir), { schema }) as unknown as AppDb;
}

/** One small pool per function instance, so requests reuse open connections. */
function neonDb(): AppDb {
  if (store.__neon) return store.__neon.db;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");

  neonConfig.webSocketConstructor = WebSocket;
  const pool = new Pool({ connectionString, max: 5, idleTimeoutMillis: 5_000 });
  // An idle connection can drop when Neon suspends. The pool replaces it.
  pool.on("error", (error: Error) => console.error(`Database pool: ${error.message}`));
  attachDatabasePool(pool);

  const db = drizzle(pool, { schema }) as unknown as AppDb;
  store.__neon = { pool, db };
  return db;
}

/** Runs work with a database. A pool is used because writes need transactions. */
export async function withDb<T>(work: (db: AppDb) => Promise<T>): Promise<T> {
  if (usesLocalDb()) {
    store.__localDb ??= openLocalDb(process.env.PGLITE_DATA_DIR!);
    return work(await store.__localDb);
  }
  return work(neonDb());
}

/** For command-line scripts, which must close the pool before they can exit. */
export async function closeDb(): Promise<void> {
  const open = store.__neon;
  store.__neon = undefined;
  await open?.pool.end();
}
