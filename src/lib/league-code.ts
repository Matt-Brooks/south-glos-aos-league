import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "../db/schema";

/**
 * The shared league code that lets a phone plan games, submit lists and enter
 * scores. Only a salted hash is stored. A phone that enters the right code gets
 * a cookie signed against the current hash, so changing the code signs every
 * phone out.
 */
export const LEAGUE_CODE_SETTING = "league_code_hash";
export const LEAGUE_ACCESS_COOKIE = "league_access";
export const LEAGUE_ACCESS_TTL_SECONDS = 60 * 60 * 24 * 365;
export const LEAGUE_CODE_MIN = 4;
export const LEAGUE_CODE_MAX = 40;

type Db<T extends PgQueryResultHKT> = PgDatabase<T, typeof schema>;

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Codes are compared ignoring case and surrounding spaces, so they're easy to type on a phone. */
export const normaliseCode = (code: string) => code.trim().toLowerCase();

export function leagueCodeProblem(code: string): string | null {
  const length = normaliseCode(code).length;
  if (length < LEAGUE_CODE_MIN) return `Use at least ${LEAGUE_CODE_MIN} characters.`;
  if (length > LEAGUE_CODE_MAX) return `Use at most ${LEAGUE_CODE_MAX} characters.`;
  return null;
}

/** `salt:hash`, for storing. */
export function hashLeagueCode(code: string, salt = randomBytes(16).toString("hex")): string {
  return `${salt}:${createHash("sha256").update(`${salt}:${normaliseCode(code)}`).digest("hex")}`;
}

export function leagueCodeMatches(input: string, stored: string | null): boolean {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = hashLeagueCode(input, salt).split(":")[1];
  return timingSafeEqual(digest(candidate), digest(hash));
}

/** The cookie value for a phone that entered the current code. */
export function leagueAccessToken(stored: string, secret: string): string {
  return createHmac("sha256", secret).update(`league:${stored}`).digest("hex");
}

export function leagueAccessValid(token: string | undefined, stored: string | null, secret: string | undefined): boolean {
  if (!token || !stored || !secret) return false;
  return timingSafeEqual(digest(token), digest(leagueAccessToken(stored, secret)));
}

export async function fetchLeagueCodeHash<T extends PgQueryResultHKT>(db: Db<T>): Promise<string | null> {
  const [row] = await db
    .select({ value: schema.siteSettings.value })
    .from(schema.siteSettings)
    .where(eq(schema.siteSettings.key, LEAGUE_CODE_SETTING));
  return row?.value ?? null;
}

/** Sets or changes the code. Never logs the code or its hash. */
export async function saveLeagueCode<T extends PgQueryResultHKT>(db: Db<T>, code: string, who: string): Promise<void> {
  const problem = leagueCodeProblem(code);
  if (problem) throw new Error(problem);
  await db.transaction(async (tx) => {
    const had = (await fetchLeagueCodeHash(tx)) !== null;
    const value = hashLeagueCode(code);
    await tx
      .insert(schema.siteSettings)
      .values({ key: LEAGUE_CODE_SETTING, value })
      .onConflictDoUpdate({ target: schema.siteSettings.key, set: { value, updatedAt: new Date() } });
    await tx.insert(schema.auditLog).values({
      who,
      action: had ? "change_league_code" : "set_league_code",
      entity: `setting:${LEAGUE_CODE_SETTING}`,
      before: null,
      after: null,
    });
  });
}
