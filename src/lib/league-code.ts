import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "../db/schema";
import { LEAGUE_CODE_HASH, LEAGUE_CODE_SEALED } from "./secret-settings";

/**
 * The shared league code that lets a phone plan games, submit lists and enter
 * scores. Only a salted hash is stored. A phone that enters the right code gets
 * a cookie signed against the current hash, so changing the code signs every
 * phone out. So admins can see and copy it, the code is also kept encrypted
 * with SESSION_SECRET. Neither row is ever exported or backed up.
 */
export const LEAGUE_CODE_SETTING = LEAGUE_CODE_HASH;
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

const sealKey = (secret: string) => createHash("sha256").update(`league-code-key:${secret}`).digest();

/** The code encrypted with AES-256-GCM, as `v1:iv:tag:ciphertext`. */
export function sealLeagueCode(code: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", sealKey(secret), iv);
  const text = Buffer.concat([cipher.update(code.trim(), "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), text].map((part) => (typeof part === "string" ? part : part.toString("base64url"))).join(":");
}

/** The code, or null if it can't be read, such as after SESSION_SECRET changed. */
export function openLeagueCode(sealed: string | null, secret: string | undefined): string | null {
  if (!sealed || !secret) return null;
  try {
    const [version, iv, tag, text] = sealed.split(":");
    if (version !== "v1" || !iv || !tag || text === undefined) return null;
    const decipher = createDecipheriv("aes-256-gcm", sealKey(secret), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(text, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** The current code for /admin, or null when it isn't set or was set before codes were kept. */
export async function fetchLeagueCodeForAdmin<T extends PgQueryResultHKT>(db: Db<T>, secret: string | undefined): Promise<string | null> {
  const [row] = await db
    .select({ value: schema.siteSettings.value })
    .from(schema.siteSettings)
    .where(eq(schema.siteSettings.key, LEAGUE_CODE_SEALED));
  return openLeagueCode(row?.value ?? null, secret);
}

export async function fetchLeagueCodeHash<T extends PgQueryResultHKT>(db: Db<T>): Promise<string | null> {
  const [row] = await db
    .select({ value: schema.siteSettings.value })
    .from(schema.siteSettings)
    .where(eq(schema.siteSettings.key, LEAGUE_CODE_SETTING));
  return row?.value ?? null;
}

/** Sets or changes the code. Never logs the code or its hash. */
export async function saveLeagueCode<T extends PgQueryResultHKT>(
  db: Db<T>,
  code: string,
  who: string,
  secret: string | undefined,
): Promise<void> {
  const problem = leagueCodeProblem(code);
  if (problem) throw new Error(problem);
  await db.transaction(async (tx) => {
    const existing = await fetchLeagueCodeHash(tx);
    const had = existing !== null;
    // Saving the same code again keeps its hash, so phones that entered it stay signed in.
    const same = leagueCodeMatches(code, existing);
    const value = same ? existing! : hashLeagueCode(code);
    await tx
      .insert(schema.siteSettings)
      .values({ key: LEAGUE_CODE_SETTING, value })
      .onConflictDoUpdate({ target: schema.siteSettings.key, set: { value, updatedAt: new Date() } });
    if (secret) {
      const sealed = sealLeagueCode(code, secret);
      await tx
        .insert(schema.siteSettings)
        .values({ key: LEAGUE_CODE_SEALED, value: sealed })
        .onConflictDoUpdate({ target: schema.siteSettings.key, set: { value: sealed, updatedAt: new Date() } });
    }
    await tx.insert(schema.auditLog).values({
      who,
      action: same ? "resave_league_code" : had ? "change_league_code" : "set_league_code",
      entity: `setting:${LEAGUE_CODE_SETTING}`,
      before: null,
      after: null,
    });
  });
}
