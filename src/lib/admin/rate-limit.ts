import { createHmac } from "node:crypto";
import { eq, lt, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "../../db/schema";

const { loginAttempts } = schema;

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const MAX_ATTEMPTS_PER_CLIENT = 5;
/** Slows an attack spread across many addresses. */
export const MAX_ATTEMPTS_OVERALL = 50;
const OVERALL_KEY = "overall";

type Db<T extends PgQueryResultHKT> = PgDatabase<T, typeof schema>;

export function clientKey(ip: string, secret: string): string {
  return `client:${createHmac("sha256", secret).update(`login:${ip}`).digest("hex")}`;
}

async function bump<T extends PgQueryResultHKT>(db: Db<T>, key: string, now: Date) {
  const cutoff = new Date(now.getTime() - LOGIN_WINDOW_MS).toISOString();
  const expired = sql`"login_attempts"."window_started_at" <= ${cutoff}::timestamptz`;
  const [row] = await db
    .insert(loginAttempts)
    .values({ key, count: 1, windowStartedAt: now })
    .onConflictDoUpdate({
      target: loginAttempts.key,
      set: {
        count: sql`CASE WHEN ${expired} THEN 1 ELSE "login_attempts"."count" + 1 END`,
        windowStartedAt: sql`CASE WHEN ${expired} THEN ${now.toISOString()}::timestamptz ELSE "login_attempts"."window_started_at" END`,
      },
    })
    .returning({ count: loginAttempts.count });
  return row.count;
}

/** Counts an attempt before the password is checked. False means refuse it. */
export async function allowLoginAttempt<T extends PgQueryResultHKT>(
  db: Db<T>,
  key: string,
  now = new Date(),
): Promise<boolean> {
  await db
    .delete(loginAttempts)
    .where(lt(loginAttempts.windowStartedAt, new Date(now.getTime() - LOGIN_WINDOW_MS)));
  const client = await bump(db, key, now);
  const overall = await bump(db, OVERALL_KEY, now);
  return client <= MAX_ATTEMPTS_PER_CLIENT && overall <= MAX_ATTEMPTS_OVERALL;
}

/**
 * Counts one action for a key in the same 15-minute window as logins, and says
 * whether it is within `limit`. Used for league code guesses and public writes.
 */
export async function allowWithinLimit<T extends PgQueryResultHKT>(
  db: Db<T>,
  key: string,
  limit: number,
  now = new Date(),
): Promise<boolean> {
  await db
    .delete(loginAttempts)
    .where(lt(loginAttempts.windowStartedAt, new Date(now.getTime() - LOGIN_WINDOW_MS)));
  return (await bump(db, key, now)) <= limit;
}

/** A rate-limit key for one client and purpose that doesn't store the IP. */
export function purposeKey(purpose: string, ip: string, secret: string): string {
  return `${purpose}:${createHmac("sha256", secret).update(`${purpose}:${ip}`).digest("hex")}`;
}

export async function clearLoginAttempts<T extends PgQueryResultHKT>(
  db: Db<T>,
  key: string,
): Promise<void> {
  await db.delete(loginAttempts).where(eq(loginAttempts.key, key));
}
