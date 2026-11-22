import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "../db/schema";
import { loadImport } from "../import/load";
import { readImportSources } from "../import/read-sources";
import { buildImport } from "../import/transform";
import { setListRulesSource } from "./rules-override";

const data = buildImport(readImportSources());
const db = drizzle(new PGlite(), { schema });

async function seat(gameNumber: number, playerName: string) {
  const [row] = await db
    .select({
      gameId: schema.gamePlayers.gameId,
      playerId: schema.gamePlayers.playerId,
      score: schema.gamePlayers.score,
      rulesSource: schema.gamePlayers.rulesSource,
      rulesSourceBasis: schema.gamePlayers.rulesSourceBasis,
    })
    .from(schema.gamePlayers)
    .innerJoin(schema.games, eq(schema.gamePlayers.gameId, schema.games.id))
    .innerJoin(schema.players, eq(schema.gamePlayers.playerId, schema.players.id))
    .where(
      and(
        eq(schema.games.gameNumber, gameNumber),
        eq(schema.players.name, playerName),
      ),
    );
  return row;
}

describe("setListRulesSource", () => {
  beforeAll(async () => {
    await migrate(db, { migrationsFolder: join(process.cwd(), "drizzle") });
    await loadImport(db, data);
  });

  it("sets the source, marks it manual and writes an audit entry", async () => {
    const before = await seat(1, "Thom");
    expect(before.rulesSource).toBe("battletome");

    await setListRulesSource(db, {
      gameId: before.gameId,
      playerId: before.playerId,
      rulesSource: "index",
      who: "admin",
    });

    const after = await seat(1, "Thom");
    expect(after).toMatchObject({
      rulesSource: "index",
      rulesSourceBasis: "manual",
    });

    const entries = await db.select().from(schema.auditLog);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      who: "admin",
      action: "set_rules_source",
      entity: `game_player:${before.gameId}:${before.playerId}`,
      before: { rulesSource: "battletome", rulesSourceBasis: "date_comparison" },
      after: { rulesSource: "index", rulesSourceBasis: "manual" },
    });
  });

  it("keeps a manual override through a re-import", async () => {
    await loadImport(db, data, { force: true });
    expect(await seat(1, "Thom")).toMatchObject({
      rulesSource: "index",
      rulesSourceBasis: "manual",
    });
  });

  it("applies score corrections to a manual row but keeps its rules", async () => {
    const changed = structuredClone(data);
    const game = changed.games.find((g) => g.gameNumber === 1)!;
    const thom = game.players.find((p) => p.player === "Thom")!;
    thom.score = 1;
    thom.rulesSource = "battletome";
    thom.rulesSourceBasis = "date_comparison";

    await loadImport(db, changed, { force: true });

    expect(await seat(1, "Thom")).toMatchObject({
      score: 1,
      rulesSource: "index",
      rulesSourceBasis: "manual",
    });
    await loadImport(db, data, { force: true });
    expect((await seat(1, "Thom")).score).toBe(61);
  });

  it("still updates rules on a row that is not manual", async () => {
    const changed = structuredClone(data);
    const game = changed.games.find((g) => g.gameNumber === 2)!;
    game.players.find((p) => p.player === "Jonty")!.rulesSource = "index";

    await loadImport(db, changed, { force: true });
    expect((await seat(2, "Jonty")).rulesSource).toBe("index");
    await loadImport(db, data, { force: true });
    expect((await seat(2, "Jonty")).rulesSource).toBe("battletome");
  });

  it("keeps game 18's manual battletome through a re-import", async () => {
    await loadImport(db, data, { force: true });
    expect(await seat(18, "Kurt")).toMatchObject({
      rulesSource: "battletome",
      rulesSourceBasis: "manual",
    });
  });

  it("refuses a player with no list and writes no audit entry", async () => {
    const jonty = await seat(4, "Jonty");
    const count = (await db.select().from(schema.auditLog)).length;
    await expect(
      setListRulesSource(db, {
        gameId: jonty.gameId,
        playerId: jonty.playerId,
        rulesSource: "index",
        who: "admin",
      }),
    ).rejects.toThrow("no list");
    expect(await db.select().from(schema.auditLog)).toHaveLength(count);
  });
});
