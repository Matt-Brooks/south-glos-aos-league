import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pendingMessage, pendingMigrations, shouldCheckMigrations, type JournalEntry } from "./migrations";

const journal: JournalEntry[] = [
  { tag: "0000_init", when: 100 },
  { tag: "0001_more", when: 200 },
  { tag: "0002_latest", when: 300 },
];

describe("migration check", () => {
  it("finds nothing pending when the last applied migration is the newest", () => {
    expect(pendingMigrations(journal, 300)).toEqual([]);
  });

  it("lists every migration newer than the last applied one, in order", () => {
    expect(pendingMigrations(journal, 100)).toEqual(["0001_more", "0002_latest"]);
  });

  it("treats a database with no migrations as missing all of them", () => {
    expect(pendingMigrations(journal, null)).toEqual(["0000_init", "0001_more", "0002_latest"]);
  });

  it("checks production builds only", () => {
    expect(shouldCheckMigrations({ VERCEL_ENV: "production" })).toBe(true);
    expect(shouldCheckMigrations({ VERCEL_ENV: "preview" })).toBe(false);
    expect(shouldCheckMigrations({})).toBe(false);
  });

  it("says what to do next", () => {
    expect(pendingMessage(["0007_new"])).toMatch(/missing this migration: 0007_new[\s\S]*redeploy/);
  });

  it("reads the real journal, whose entries are in time order", () => {
    const { entries } = JSON.parse(readFileSync(join(process.cwd(), "drizzle/meta/_journal.json"), "utf8")) as {
      entries: JournalEntry[];
    };
    expect(entries.length).toBeGreaterThan(0);
    const times = entries.map((entry) => entry.when);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(pendingMigrations(entries, times.at(-1)!)).toEqual([]);
  });
});
