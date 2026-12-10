import { cookies } from "next/headers";
import { withDb } from "@/db";
import { assertSameOrigin, clientIp } from "./admin/guard";
import { allowWithinLimit, purposeKey } from "./admin/rate-limit";
import {
  LEAGUE_ACCESS_COOKIE,
  LEAGUE_ACCESS_TTL_SECONDS,
  fetchLeagueCodeHash,
  leagueAccessToken,
  leagueAccessValid,
  leagueCodeMatches,
} from "./league-code";
import { isAdmin } from "./session";

/** Wrong guesses allowed per client in 15 minutes. */
export const CODE_ATTEMPTS = 8;
/** League-code changes allowed per client in 15 minutes. */
export const WRITES_PER_WINDOW = 60;
/** In-game questions allowed per client in 15 minutes. */
export const ASKS_PER_WINDOW = 60;
/** In-game counter saves (Command Points and the like) allowed per client in 15 minutes. */
export const TRACKS_PER_WINDOW = 300;

export class LeagueAccessError extends Error {}

export type LeagueAccess = "admin" | "code" | "none" | "unset";

/** Whether this request may change planned games, and why. `unset` means no code exists yet. */
export async function leagueAccess(): Promise<LeagueAccess> {
  if (await isAdmin()) return "admin";
  const stored = await withDb((db) => fetchLeagueCodeHash(db));
  if (!stored) return "unset";
  const token = (await cookies()).get(LEAGUE_ACCESS_COOKIE)?.value;
  return leagueAccessValid(token, stored, process.env.SESSION_SECRET) ? "code" : "none";
}

export const canChange = (access: LeagueAccess) => access === "admin" || access === "code";

/**
 * Every planned-game write calls this first: same site, the league code (or an
 * admin session), and a per-client limit.
 */
export async function requireLeagueAccess(): Promise<LeagueAccess> {
  await assertSameOrigin();
  const access = await leagueAccess();
  if (!canChange(access)) throw new LeagueAccessError("Enter the league code first.");
  const secret = process.env.SESSION_SECRET ?? "";
  const ip = await clientIp();
  const allowed = await withDb((db) => allowWithinLimit(db, purposeKey("write", ip, secret), WRITES_PER_WINDOW));
  if (!allowed) throw new LeagueAccessError("Too many changes. Try again in 15 minutes.");
  return access;
}

/**
 * In-game questions need the league code too, with their own limit, so an
 * answerer that costs money per question can replace the free one safely.
 */
export async function requireLeagueAsk(): Promise<LeagueAccess> {
  await assertSameOrigin();
  const access = await leagueAccess();
  if (!canChange(access)) throw new LeagueAccessError("Enter the league code first.");
  const secret = process.env.SESSION_SECRET ?? "";
  const ip = await clientIp();
  const allowed = await withDb((db) => allowWithinLimit(db, purposeKey("ask", ip, secret), ASKS_PER_WINDOW));
  if (!allowed) throw new LeagueAccessError("Too many questions. Try again in 15 minutes.");
  return access;
}

/**
 * In-game counters change many times a game, so they have their own, larger
 * limit and don't use up the one for planning changes.
 */
export async function requireLeagueTrack(): Promise<LeagueAccess> {
  await assertSameOrigin();
  const access = await leagueAccess();
  if (!canChange(access)) throw new LeagueAccessError("Enter the league code first.");
  const secret = process.env.SESSION_SECRET ?? "";
  const ip = await clientIp();
  const allowed = await withDb((db) => allowWithinLimit(db, purposeKey("track", ip, secret), TRACKS_PER_WINDOW));
  if (!allowed) throw new LeagueAccessError("Too many changes. Try again in 15 minutes.");
  return access;
}

/** Checks a code and, when it's right, remembers this phone for a year. */
export async function enterLeagueCode(code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertSameOrigin();
  const secret = process.env.SESSION_SECRET;
  if (!secret) return { ok: false, error: "The site isn't set up for codes yet." };
  const ip = await clientIp();
  const [stored, allowed] = await withDb((db) =>
    Promise.all([fetchLeagueCodeHash(db), allowWithinLimit(db, purposeKey("code", ip, secret), CODE_ATTEMPTS)]),
  );
  if (!stored) return { ok: false, error: "Ask an admin to set the league code first." };
  if (!allowed) return { ok: false, error: "Too many tries. Try again in 15 minutes." };
  if (!leagueCodeMatches(code, stored)) return { ok: false, error: "That code didn't work." };
  (await cookies()).set(LEAGUE_ACCESS_COOKIE, leagueAccessToken(stored, secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: LEAGUE_ACCESS_TTL_SECONDS,
  });
  return { ok: true };
}
