import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { AppDb } from "../db";
import * as schema from "../db/schema";
import { seededDb } from "../test/db";
import { exportTableCsv } from "./admin/export";
import {
  PasswordChangeError,
  adminPasswordMatches,
  changeAdminPassword,
  fetchAdminPasswordHash,
  hashAdminPassword,
  newPasswordProblem,
  sessionVersion,
  storedPasswordMatches,
} from "./admin-password";

const ENV = "the-original-env-password";

describe("admin password", () => {
  it("needs a long enough password, typed the same twice", () => {
    expect(newPasswordProblem("short", "short")).toMatch(/at least 12/);
    expect(newPasswordProblem("a long new password", "a long new passwort")).toMatch(/don't match/);
    expect(newPasswordProblem("x".repeat(201), "x".repeat(201))).toMatch(/at most/);
    expect(newPasswordProblem("a long new password", "a long new password")).toBeNull();
  });

  it("stores a salted hash that only the right password matches", () => {
    const stored = hashAdminPassword("a long new password");
    expect(stored).toMatch(/^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/);
    expect(stored).not.toContain("a long new password");
    expect(hashAdminPassword("a long new password")).not.toBe(stored);
    expect(storedPasswordMatches("a long new password", stored)).toBe(true);
    expect(storedPasswordMatches("a long new passwore", stored)).toBe(false);
    expect(storedPasswordMatches("anything", "plain-text")).toBe(false);
  });

  it("uses ADMIN_PASSWORD until changed, then only the new password", () => {
    expect(adminPasswordMatches(ENV, null, ENV)).toBe(true);
    const stored = hashAdminPassword("a long new password");
    expect(adminPasswordMatches(ENV, stored, ENV)).toBe(false);
    expect(adminPasswordMatches("a long new password", stored, ENV)).toBe(true);
  });

  it("changes the version, so other devices are signed out", () => {
    expect(sessionVersion(null)).toBe("env");
    const a = sessionVersion(hashAdminPassword("first long password"));
    const b = sessionVersion(hashAdminPassword("first long password"));
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(a).not.toBe(b);
  });

  it("checks the current password, logs the change without secrets, and never exports the hash", async () => {
    const db = seededDb() as unknown as AppDb;
    const change = (current: string, next: string, confirm = next) =>
      changeAdminPassword(db, { current, next, confirm }, "admin", ENV);

    await expect(change("wrong password", "a long new password")).rejects.toThrow(/current password/);
    await expect(change(ENV, "a long new password", "something else entirely")).rejects.toThrow(PasswordChangeError);
    await expect(change(ENV, ENV)).rejects.toThrow(/different/);
    expect(await fetchAdminPasswordHash(db)).toBeNull();

    const version = await change(ENV, "a long new password");
    const stored = await fetchAdminPasswordHash(db);
    expect(version).toBe(sessionVersion(stored));
    expect(adminPasswordMatches("a long new password", stored, ENV)).toBe(true);
    await expect(change(ENV, "another long password")).rejects.toThrow(/current password/);
    await change("a long new password", "another long password");

    const log = await db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "change_admin_password"));
    expect(log).toHaveLength(2);
    expect(JSON.stringify(log)).not.toMatch(/long|scrypt/);
    expect(await exportTableCsv(db, "site_settings")).not.toContain("admin_password_hash");
  });
});
