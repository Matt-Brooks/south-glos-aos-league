import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "../db/schema";
import { passwordMatches } from "./auth";
import { newPasswordProblem } from "./admin-password-rules";
import { ADMIN_PASSWORD_HASH } from "./secret-settings";

/**
 * The admin password. Until an admin changes it, it's the ADMIN_PASSWORD
 * environment variable. Once changed on /admin, a salted scrypt hash in
 * site_settings replaces it. Deleting that row goes back to the variable.
 */
export { ADMIN_PASSWORD_MAX, ADMIN_PASSWORD_MIN, newPasswordProblem } from "./admin-password-rules";

type Db<T extends PgQueryResultHKT> = PgDatabase<T, typeof schema>;

export class PasswordChangeError extends Error {}

/** `scrypt:salt:hash`, for storing. */
export function hashAdminPassword(password: string, salt = randomBytes(16).toString("hex")): string {
  return `scrypt:${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function storedPasswordMatches(password: string, stored: string): boolean {
  const [kind, salt, hash] = stored.split(":");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

/**
 * Part of every admin session token, so changing the password signs out every
 * other device. `env` while the password is still the environment variable.
 */
export const sessionVersion = (stored: string | null) =>
  stored ? createHash("sha256").update(stored).digest("hex").slice(0, 16) : "env";

export async function fetchAdminPasswordHash<T extends PgQueryResultHKT>(db: Db<T>): Promise<string | null> {
  const [row] = await db
    .select({ value: schema.siteSettings.value })
    .from(schema.siteSettings)
    .where(eq(schema.siteSettings.key, ADMIN_PASSWORD_HASH));
  return row?.value ?? null;
}

/** Checks a password against the changed one if there is one, otherwise ADMIN_PASSWORD. */
export function adminPasswordMatches(input: string, stored: string | null, envPassword: string | undefined): boolean {
  return stored ? storedPasswordMatches(input, stored) : passwordMatches(input, envPassword);
}

/** Changes the password after checking the current one. Returns the new session version. */
export async function changeAdminPassword<T extends PgQueryResultHKT>(
  db: Db<T>,
  input: { current: string; next: string; confirm: string },
  who: string,
  envPassword: string | undefined,
): Promise<string> {
  const problem = newPasswordProblem(input.next, input.confirm);
  if (problem) throw new PasswordChangeError(problem);
  return db.transaction(async (tx) => {
    const stored = await fetchAdminPasswordHash(tx);
    if (!adminPasswordMatches(input.current, stored, envPassword)) {
      throw new PasswordChangeError("The current password isn't right.");
    }
    if (adminPasswordMatches(input.next, stored, envPassword)) {
      throw new PasswordChangeError("The new password must be different.");
    }
    const value = hashAdminPassword(input.next);
    await tx
      .insert(schema.siteSettings)
      .values({ key: ADMIN_PASSWORD_HASH, value })
      .onConflictDoUpdate({ target: schema.siteSettings.key, set: { value, updatedAt: new Date() } });
    // Never the password or its hash.
    await tx.insert(schema.auditLog).values({
      who,
      action: "change_admin_password",
      entity: `setting:${ADMIN_PASSWORD_HASH}`,
      before: null,
      after: null,
    });
    return sessionVersion(value);
  });
}
