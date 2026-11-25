import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "../db/schema";
import { loadImport } from "./load";
import { readImportSources } from "./read-sources";
import { buildImport } from "./transform";

const data = buildImport(readImportSources());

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
    factionReleases: sortRows(await db.select().from(schema.factionReleases)),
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

  it("matches units even when there are no new games", async () => {
    // As on a database migrated after its games were imported.
    await db.update(schema.listUnits).set({ unitId: null, firstSeen: false, firstSeenGameId: null });
    await db.delete(schema.units);

    await loadImport(db, data);

    // A Regiment of Renown's header line is a group, not a unit.
    const entries = (await db.select().from(schema.listUnits)).filter((entry) => entry.kind !== "renown_regiment");
    expect(entries.every((entry) => entry.unitId !== null)).toBe(true);
    expect(entries.some((entry) => entry.firstSeen)).toBe(true);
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

  it("leaves edited games and lists alone unless forced", async () => {
    const [game] = await db.select().from(schema.games).where(eq(schema.games.gameNumber, 2));
    const [list] = await db.select().from(schema.lists).limit(1);
    await db.update(schema.games).set({ notes: "Edited in admin" }).where(eq(schema.games.id, game.id));
    await db.update(schema.gamePlayers).set({ score: 1 }).where(eq(schema.gamePlayers.gameId, game.id));
    await db.update(schema.lists).set({ name: "Edited list" }).where(eq(schema.lists.id, list.id));

    await loadImport(db, data);
    const [kept] = await db.select().from(schema.games).where(eq(schema.games.id, game.id));
    const keptSeats = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, game.id));
    const [keptList] = await db.select().from(schema.lists).where(eq(schema.lists.id, list.id));
    expect(kept.notes).toBe("Edited in admin");
    expect(keptSeats.every((seat) => seat.score === 1)).toBe(true);
    expect(keptList.name).toBe("Edited list");

    await loadImport(db, data, { force: true });
    const [forced] = await db.select().from(schema.games).where(eq(schema.games.id, game.id));
    const [forcedList] = await db.select().from(schema.lists).where(eq(schema.lists.id, list.id));
    expect(forced.notes).toBe(game.notes);
    expect(forcedList.name).toBe(list.name);
  });

  it("adds a new source game without touching existing ones", async () => {
    const before = await db.select().from(schema.games);
    const extra = structuredClone(data);
    const copy = structuredClone(extra.games[0]);
    copy.sourceKey = "league:999";
    copy.gameNumber = 999;
    extra.games.push(copy);
    await loadImport(db, extra);
    const after = await db.select().from(schema.games);
    expect(after).toHaveLength(before.length + 1);
    const [added] = after.filter((g) => g.sourceKey === "league:999");
    expect(
      await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, added.id)),
    ).toHaveLength(2);
    await db.delete(schema.games).where(eq(schema.games.id, added.id));
  });

  it("rolls back everything if the import fails part way", async () => {
    const before = await snapshot();
    const broken = structuredClone(data);
    broken.games[0].rounds[0].player = "Nobody";
    await expect(loadImport(db, broken, { force: true })).rejects.toThrow("Unknown player");
    expect(await snapshot()).toEqual(before);
  });
});
