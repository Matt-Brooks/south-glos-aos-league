import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { AppDb } from "../db";
import * as schema from "../db/schema";
import { seededDb } from "../test/db";
import { allowWithinLimit, purposeKey } from "./admin/rate-limit";
import {
  LEAGUE_CODE_SETTING,
  fetchLeagueCodeHash,
  hashLeagueCode,
  leagueAccessToken,
  leagueAccessValid,
  leagueCodeMatches,
  leagueCodeProblem,
  saveLeagueCode,
} from "./league-code";

const SECRET = "a-test-secret-that-is-at-least-32-characters";

describe("league code", () => {
  it("matches ignoring case and spaces, and never stores the code", () => {
    const stored = hashLeagueCode("Waaagh 26");
    expect(stored).not.toContain("waaagh");
    expect(leagueCodeMatches("  waaagh 26 ", stored)).toBe(true);
    expect(leagueCodeMatches("waaagh 25", stored)).toBe(false);
    expect(leagueCodeMatches("waaagh 26", null)).toBe(false);
    expect(leagueCodeMatches("waaagh 26", "nonsense")).toBe(false);
  });

  it("salts each hash, so the same code stores differently", () => {
    expect(hashLeagueCode("sigmar")).not.toBe(hashLeagueCode("sigmar"));
  });

  it("checks the code's length", () => {
    expect(leagueCodeProblem(" ab ")).toMatch(/at least/);
    expect(leagueCodeProblem("x".repeat(41))).toMatch(/at most/);
    expect(leagueCodeProblem("good code")).toBeNull();
  });

  it("signs phones out when the code changes", () => {
    const first = hashLeagueCode("first");
    const token = leagueAccessToken(first, SECRET);
    expect(leagueAccessValid(token, first, SECRET)).toBe(true);
    expect(leagueAccessValid(token, hashLeagueCode("second"), SECRET)).toBe(false);
    expect(leagueAccessValid(token, first, "a-different-secret-of-at-least-32-chars")).toBe(false);
    expect(leagueAccessValid(undefined, first, SECRET)).toBe(false);
    expect(leagueAccessValid(token, null, SECRET)).toBe(false);
  });

  it("stores the hash and logs the change without the code", async () => {
    const db = seededDb() as unknown as AppDb;
    expect(await fetchLeagueCodeHash(db)).toBeNull();
    await saveLeagueCode(db, "Gitz 4 Life", "admin");
    const stored = await fetchLeagueCodeHash(db);
    expect(leagueCodeMatches("gitz 4 life", stored)).toBe(true);
    await saveLeagueCode(db, "New code", "admin");
    expect(leagueCodeMatches("gitz 4 life", await fetchLeagueCodeHash(db))).toBe(false);
    const log = await db.select().from(schema.auditLog).where(eq(schema.auditLog.entity, `setting:${LEAGUE_CODE_SETTING}`));
    expect(log.map((row) => row.action)).toEqual(["set_league_code", "change_league_code"]);
    expect(JSON.stringify(log)).not.toMatch(/gitz|new code/i);
    await expect(saveLeagueCode(db, "ab", "admin")).rejects.toThrow(/at least/);
  });

  it("limits each client within the window", async () => {
    const db = seededDb() as unknown as AppDb;
    const key = purposeKey("code", "1.2.3.4", SECRET);
    expect(key).not.toContain("1.2.3.4");
    const now = new Date("2026-11-25T12:00:00Z");
    for (let i = 0; i < 3; i++) expect(await allowWithinLimit(db, key, 3, now)).toBe(true);
    expect(await allowWithinLimit(db, key, 3, now)).toBe(false);
    expect(await allowWithinLimit(db, key, 3, new Date("2026-11-25T12:16:00Z"))).toBe(true);
  });
});
