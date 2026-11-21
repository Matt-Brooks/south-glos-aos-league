import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "../db/schema";
import { loadImport } from "./load";
import { buildImport } from "./transform";
import type { RawBgStats, RawMatchedGame } from "./types";

const dataDir = join(process.cwd(), "data");
const data = buildImport({
  csvText: readFileSync(join(dataDir, "AoS_plays_with_lists.csv"), "utf8"),
  matched: JSON.parse(
    readFileSync(join(dataDir, "AoS_lists_matched.json"), "utf8"),
  ) as RawMatchedGame[],
  bgStats: JSON.parse(
    readFileSync(join(dataDir, "BGStatsExport.json"), "utf8"),
  ) as RawBgStats,
});

const client = new PGlite();
const db = drizzle(client, { schema });

async function snapshot() {
  const units = await db
    .select()
    .from(schema.listUnits)
    .orderBy(asc(schema.listUnits.listId), asc(schema.listUnits.position));
  const enhancements = await db
    .select({
      listId: schema.listUnits.listId,
      position: schema.listUnits.position,
      name: schema.unitEnhancements.name,
      points: schema.unitEnhancements.points,
      included: schema.unitEnhancements.includedInUnitPoints,
    })
    .from(schema.unitEnhancements)
    .innerJoin(
      schema.listUnits,
      eq(schema.unitEnhancements.listUnitId, schema.listUnits.id),
    )
    .orderBy(
      asc(schema.listUnits.listId),
      asc(schema.listUnits.position),
      asc(schema.unitEnhancements.name),
    );
  const sortRows = <T>(rows: T[]) =>
    rows
      .map((row) => JSON.stringify(row))
      .sort();

  return {
    players: sortRows(await db.select().from(schema.players)),
    factions: sortRows(await db.select().from(schema.factions)),
    battleplans: sortRows(await db.select().from(schema.battleplans)),
    lists: sortRows(await db.select().from(schema.lists)),
    games: sortRows(await db.select().from(schema.games)),
    gamePlayers: sortRows(await db.select().from(schema.gamePlayers)),
    rounds: sortRows(await db.select().from(schema.rounds)),
    tacticsScored: sortRows(await db.select().from(schema.tacticsScored)),
    listTactics: sortRows(await db.select().from(schema.listTactics)),
    // Unit ids are regenerated on each run, so compare their content only.
    units: units.map(({ id: _id, ...unit }) => JSON.stringify(unit)),
    enhancements: enhancements.map((row) => JSON.stringify(row)),
  };
}

describe("loadImport", () => {
  beforeAll(async () => {
    await migrate(db, { migrationsFolder: join(process.cwd(), "drizzle") });
    await loadImport(db, data);
  });

  it("writes the expected row counts", async () => {
    const snap = await snapshot();
    expect(snap.games).toHaveLength(99);
    expect(snap.lists).toHaveLength(37);
    expect(snap.rounds).toHaveLength(150);
    expect(snap.tacticsScored).toHaveLength(5);
    expect(snap.gamePlayers).toHaveLength(99 * 2);
    expect(snap.players).toHaveLength(data.players.length);
    expect(snap.units).toHaveLength(
      data.lists.reduce((n, list) => n + list.units.length, 0),
    );
  });

  it("marks imported games as confirmed", async () => {
    const rows = await db.select().from(schema.games);
    expect(rows.every((game) => game.status === "confirmed")).toBe(true);
  });

  it("stores game 13 with its corrected date", async () => {
    const [game] = await db
      .select()
      .from(schema.games)
      .where(eq(schema.games.gameNumber, 13));
    expect(game.playedOn).toBe("2026-03-23");
    expect(game.recordedOn).toBe("2026-03-24");
  });

  it("changes nothing when run again", async () => {
    const before = await snapshot();
    await loadImport(db, data);
    expect(await snapshot()).toEqual(before);
  });

  it("keeps game status, screenshots and audit log on re-import", async () => {
    const [game] = await db
      .select()
      .from(schema.games)
      .where(eq(schema.games.gameNumber, 1));
    await db
      .update(schema.games)
      .set({ status: "draft" })
      .where(eq(schema.games.id, game.id));
    await db
      .insert(schema.screenshots)
      .values({ gameId: game.id, kind: "score", path: "scores/game-1.png" });
    await db.insert(schema.auditLog).values({
      who: "admin",
      action: "update",
      entity: `game:${game.id}`,
      before: { status: "confirmed" },
      after: { status: "draft" },
    });

    await loadImport(db, data);

    const [after] = await db
      .select()
      .from(schema.games)
      .where(eq(schema.games.id, game.id));
    expect(after.status).toBe("draft");
    expect(await db.select().from(schema.screenshots)).toHaveLength(1);
    expect(await db.select().from(schema.auditLog)).toHaveLength(1);
  });

  it("rolls back everything if the import fails part way", async () => {
    const before = await snapshot();
    const broken = structuredClone(data);
    broken.games[0].rounds[0].player = "Nobody";
    await expect(loadImport(db, broken)).rejects.toThrow("Unknown player");
    expect(await snapshot()).toEqual(before);
  });
});
