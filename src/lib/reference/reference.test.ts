import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { saveGameAction, saveListAction } from "@/app/admin/actions";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { loadImport } from "../../import/load";
import { readImportSources } from "../../import/read-sources";
import { hasErrors } from "../../import/report";
import { buildImport } from "../../import/transform";
import { emptyGameInput, type GameInput } from "../admin/game-input";
import { fetchGameDetail, fetchGames, type GameView, type SeatView } from "../games";
import { battleplanUsage, tacticCardUsage } from "../stats/reference-usage";
import { fetchReferenceOptions } from "./queries";
import {
  defaultHandbookYear,
  matchPastedNames,
  resolveName,
  type ReferenceOptions,
} from "./resolve";

const holder = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/admin/guard", () => ({
  ADMIN_ACTOR: "admin",
  assertSameOrigin: vi.fn(),
  clientIp: vi.fn(),
  requireAdminAction: vi.fn(),
}));
vi.mock("@/db", () => ({
  withDb: (work: (db: unknown) => Promise<unknown>) => work(holder.db),
}));

const LIST = `Reference Test 960/1000 pts
Soulblight Gravelords
Bacchanal of Blood
General's Handbook 2025-26
Drops: 2
Battle Tactic Cards: Intercept and Recover, Master The Paths

General's Regiment
Radukar the Beast (250)
• General
Askurgan Trueblades (130)
Dire Wolves (150)
Vargheists (120)
Deathrattle Skeletons (90)

Regiment 1
Vengorian Lord (220)`;

const sources = readImportSources();
const data = buildImport(sources);
const pg = drizzle(new PGlite(), { schema });
const db = pg as unknown as AppDb;
let reference: ReferenceOptions;
let matt: number;
let kurt: number;
let soulblight: number;
let skaven: number;
let counter = 0;

const plan = (name: string) => reference.battleplans.find((p) => p.name === name)!.id;
const card = (name: string) => reference.cards.find((c) => c.name === name)!.id;

function game(over: Partial<GameInput> = {}): GameInput {
  const input = emptyGameInput(`reference-${++counter}`, "2026-01-15", "2025-26");
  input.scoring = "manual";
  input.battleplanId = plan("Roiling Roots");
  input.seats[0] = {
    ...input.seats[0],
    playerId: matt,
    factionId: soulblight,
    listMode: "text",
    listText: LIST,
    tacticCardIds: [card("Intercept and Recover"), card("Master the Paths")],
    manualScore: 60,
  };
  input.seats[1] = { ...input.seats[1], playerId: kurt, factionId: skaven, manualScore: 40 };
  return { ...input, ...over };
}

const withCards = (ids: number[]) => {
  const input = game();
  input.seats[0].tacticCardIds = ids;
  return input;
};
const listCount = async () => (await db.select().from(schema.lists)).length;

async function expectRejected(input: GameInput, message: RegExp) {
  const before = await listCount();
  const games = (await db.select().from(schema.games)).length;
  const result = await saveGameAction("csrf", input, "draft");
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.errors.join(" ")).toMatch(message);
  expect(await listCount()).toBe(before);
  expect(await db.select().from(schema.games)).toHaveLength(games);
}

beforeAll(async () => {
  holder.db = db;
  await migrate(pg, { migrationsFolder: join(process.cwd(), "drizzle") });
  await loadImport(pg, data);
  reference = await fetchReferenceOptions(db);
  const players = await db.select().from(schema.players);
  const factions = await db.select().from(schema.factions);
  matt = players.find((p) => p.name === "Matt")!.id;
  kurt = players.find((p) => p.name === "Kurt")!.id;
  soulblight = factions.find((f) => f.name === "Soulblight Gravelords")!.id;
  skaven = factions.find((f) => f.name === "Skaven")!.id;
});

describe("alias resolution", () => {
  const { aliases } = sources.reference;
  const cards = ["Master the Paths", "Legend of the Parch"];

  it("returns an exact name", () => {
    expect(resolveName("Master the Paths", aliases.battle_tactic_cards, cards)).toBe("Master the Paths");
  });

  it("resolves every alias in the file to a real name", () => {
    expect(resolveName("Master The Paths", aliases.battle_tactic_cards, cards)).toBe("Master the Paths");
    expect(resolveName("Legend of The Parch", aliases.battle_tactic_cards, cards)).toBe("Legend of the Parch");
    expect(
      resolveName("What's Yours is Ours", aliases.battleplans, ["What's Yours Is Ours"]),
    ).toBe("What's Yours Is Ours");
  });

  it("trims spaces but does not guess at other spellings", () => {
    expect(resolveName("  Master the Paths ", aliases.battle_tactic_cards, cards)).toBe("Master the Paths");
    expect(resolveName("MASTER THE PATHS", aliases.battle_tactic_cards, cards)).toBeNull();
    expect(resolveName("Master Paths", aliases.battle_tactic_cards, cards)).toBeNull();
  });

  it("does not treat object built-ins as aliases", () => {
    expect(resolveName("constructor", aliases.battleplans, ["Roiling Roots"])).toBeNull();
  });

  it("flags unrecognised names in a pasted list for this handbook only", () => {
    const names = matchPastedNames(
      { tactics: ["Master The Paths", "Made Up Card", "Smokescreen"], battleplan: "Seize the Embers" },
      "2025-26",
      reference,
    );
    expect(names.recognisedCardIds).toEqual([card("Master the Paths")]);
    expect(names.unrecognisedCards).toEqual(["Made Up Card", "Smokescreen"]);
    expect(names.battleplanUnrecognised).toBe(true);
  });
});

describe("default handbook by date", () => {
  const handbooks = sources.reference.handbooks.map((h) => ({ season: h.season, legalFrom: h.legal_from }));

  it.each([
    ["2026-07-03", "2025-26"],
    ["2026-07-04", "2026-27"],
    ["2026-07-05", "2026-27"],
    ["2025-11-22", "2025-26"],
    ["2024-10-08", "2025-26"],
    ["2027-08-01", "2026-27"],
  ])("%s defaults to %s", (date, expected) => {
    expect(defaultHandbookYear(date, handbooks)).toBe(expected);
  });

  it("does not depend on the order of the handbooks", () => {
    expect(defaultHandbookYear("2026-07-04", [...handbooks].reverse())).toBe("2026-27");
  });
});

describe("importer", () => {
  const withMatched = (mutate: (s: ReturnType<typeof readImportSources>) => void) => {
    const changed = structuredClone(sources);
    mutate(changed);
    return buildImport(changed);
  };

  it("loads 12 plans and 6 cards with 3 tactics per handbook", async () => {
    for (const season of ["2025-26", "2026-27"]) {
      expect(reference.battleplans.filter((p) => p.handbookYear === season)).toHaveLength(12);
      expect(reference.cards.filter((c) => c.handbookYear === season)).toHaveLength(6);
    }
    expect(await db.select().from(schema.battleTactics)).toHaveLength(36);
  });

  it("is idempotent", async () => {
    const snapshot = async () =>
      JSON.stringify([
        await db.select().from(schema.handbooks).orderBy(schema.handbooks.id),
        await db.select().from(schema.battleplans).orderBy(schema.battleplans.id),
        await db.select().from(schema.battleTacticCards).orderBy(schema.battleTacticCards.id),
        await db.select().from(schema.battleTactics).orderBy(schema.battleTactics.id),
      ]);
    const before = await snapshot();
    await loadImport(pg, data);
    expect(await snapshot()).toBe(before);
  });

  it("stores aliased names canonically and links games and lists", async () => {
    const [g19] = await fetchGames(db).then((all) => all.filter((g) => g.gameNumber === 19));
    expect(g19.battleplan).toBe("What's Yours Is Ours");
    const rows = await db.select().from(schema.lists);
    expect(rows.filter((l) => l.tacticCard1Id === null)).toHaveLength(3);
    expect(rows.filter((l) => l.tacticCard1Id !== null)).toHaveLength(34);
    expect(reference.battleplans.some((p) => p.name === "What's Yours is Ours")).toBe(false);
  });

  it("fails on an unknown battleplan, naming it, and writes nothing", async () => {
    const broken = withMatched((s) => {
      s.matched.find((g) => g.game_no === 6)!.battle_plan.name = "Made Up Plan";
    });
    expect(hasErrors(broken)).toBe(true);
    expect(broken.issues.find((i) => i.code === "unknown_battleplan")).toMatchObject({
      where: "Game 6",
      message: expect.stringContaining("Made Up Plan"),
    });
    const plans = (await db.select().from(schema.battleplans)).length;
    await expect(loadImport(pg, broken)).rejects.toThrow(/Made Up Plan/);
    expect(await db.select().from(schema.battleplans)).toHaveLength(plans);
  });

  it("fails on an unknown tactic card and lists every bad name", () => {
    const broken = withMatched((s) => {
      s.matched.find((g) => g.game_no === 7)!.players[0].list!.battle_tactics = ["Bad Card", "Worse Card"];
    });
    const messages = broken.issues.filter((i) => i.code === "unknown_tactic_card").map((i) => i.message);
    expect(messages).toHaveLength(2);
    expect(messages.join()).toContain("Bad Card");
    expect(messages.join()).toContain("Worse Card");
  });

  it("fails on a name from the wrong handbook", () => {
    const broken = withMatched((s) => {
      s.matched.find((g) => g.game_no === 6)!.battle_plan.name = "Seize the Embers";
    });
    expect(broken.issues.some((i) => i.code === "unknown_battleplan")).toBe(true);
  });

  it("fails when an alias points at nothing", () => {
    const broken = withMatched((s) => {
      s.reference.aliases.battleplans["Typo"] = "Does Not Exist";
    });
    expect(broken.issues.some((i) => i.code === "reference_alias")).toBe(true);
  });

  it("fails when a list has the wrong number of cards", () => {
    const broken = withMatched((s) => {
      s.matched.find((g) => g.game_no === 7)!.players[0].list!.battle_tactics = ["Master the Paths"];
    });
    expect(broken.issues.some((i) => i.code === "tactic_card_count")).toBe(true);
  });

  it("won't drop a plan that a game still uses", async () => {
    const changed = structuredClone(data);
    const handbook = changed.reference.handbooks.find((h) => h.season === "2025-26")!;
    handbook.battleplans = handbook.battleplans.filter((p) => p.name !== "Roiling Roots");
    await expect(loadImport(pg, changed)).rejects.toThrow(/Roiling Roots/);
    expect((await fetchReferenceOptions(db)).battleplans).toHaveLength(24);
  });
});

describe("saveGameAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("saves a valid game with its plan and two cards", async () => {
    const result = await saveGameAction("csrf", game(), "draft");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [row] = await db.select().from(schema.games).where(eq(schema.games.id, result.id));
    expect(row.battleplanId).toBe(plan("Roiling Roots"));
    const [seat] = await db
      .select()
      .from(schema.gamePlayers)
      .where(and(eq(schema.gamePlayers.gameId, result.id), eq(schema.gamePlayers.playerId, matt)));
    const [list] = await db.select().from(schema.lists).where(eq(schema.lists.id, seat.listId!));
    expect([list.tacticCard1Id, list.tacticCard2Id]).toEqual([card("Intercept and Recover"), card("Master the Paths")]);
    const tactics = await db.select().from(schema.listTactics).where(eq(schema.listTactics.listId, list.id));
    expect(tactics.map((t) => t.tactic).sort()).toEqual(["Intercept and Recover", "Master the Paths"]);
  });

  it("rejects a battleplan from the wrong handbook", async () => {
    await expectRejected(game({ battleplanId: plan("Seize the Embers") }), /2026-27 handbook/);
  });

  it("rejects a battleplan ID that doesn't exist", async () => {
    await expectRejected(game({ battleplanId: 999999 }), /doesn't exist/);
  });

  it("rejects a tactic card from the wrong handbook", async () => {
    await expectRejected(withCards([card("Master the Paths"), card("Smokescreen")]), /2026-27 handbook/);
  });

  it("rejects a tactic card ID that doesn't exist", async () => {
    await expectRejected(withCards([card("Master the Paths"), 999999]), /doesn't exist/);
  });

  it("rejects no cards and one card", async () => {
    await expectRejected(withCards([]), /exactly two/);
    await expectRejected(withCards([card("Master the Paths")]), /exactly two/);
  });

  it("rejects more than two cards", async () => {
    await expectRejected(
      withCards([card("Master the Paths"), card("Restless Energy"), card("Scouting Force")]),
      /exactly two/,
    );
  });

  it("rejects duplicate cards", async () => {
    await expectRejected(withCards([card("Master the Paths"), card("Master the Paths")]), /different/);
  });

  it("rejects a malformed request rather than crashing", async () => {
    const crafted = { ...game(), battleplanId: "1; DROP TABLE games" };
    expect((await saveGameAction("csrf", crafted, "draft")).ok).toBe(false);
    const injected = { ...game(), battleplan: "Free Text Plan", battleplanId: null };
    const result = await saveGameAction("csrf", injected, "draft");
    expect(result.ok).toBe(true);
    expect((await db.select().from(schema.battleplans)).some((p) => p.name === "Free Text Plan")).toBe(false);
  });

  it("requires a pick when a pasted battleplan is unrecognised", async () => {
    const input = game({ battleplanId: null });
    input.seats[0].listText = LIST.replace("Drops: 2", "Battleplan: Rooling Roots\nDrops: 2");
    await expectRejected(input, /unrecognised battleplan "Rooling Roots"/);
    const picked = structuredClone(input);
    picked.battleplanId = plan("Roiling Roots");
    picked.draftId = "reference-picked";
    expect((await saveGameAction("csrf", picked, "draft")).ok).toBe(true);
  });

  it("stores the picked card, never an unrecognised pasted name", async () => {
    const input = game();
    input.seats[0].listText = LIST.replace("Intercept and Recover, Master The Paths", "Made Up Card, Master The Paths");
    const result = await saveGameAction("csrf", input, "draft");
    expect(result.ok).toBe(true);
    const tactics = (await db.select().from(schema.listTactics)).map((t) => t.tactic);
    expect(tactics).not.toContain("Made Up Card");
  });

  it("rejects a pasted list from another handbook", async () => {
    const input = game({
      handbookYear: "2026-27",
      battleplanId: plan("Seize the Embers"),
    });
    input.seats[0].tacticCardIds = [card("Smokescreen"), card("Siege of Ashes")];
    await expectRejected(input, /handbook 2025-26/);
  });

  it("lets an imported list with no recorded cards stay blank, but no other", async () => {
    const [noCards] = (await db.select().from(schema.lists)).filter((l) => l.tacticCard1Id === null);
    const [seat] = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.listId, noCards.id));
    const [imported] = await db.select().from(schema.games).where(eq(schema.games.id, seat.gameId));
    expect(imported.gameNumber).not.toBeNull();

    const [withRecorded] = (await db.select().from(schema.lists)).filter(
      (l) => l.tacticCard1Id !== null && l.handbookYear === "2025-26",
    );
    const input = game();
    input.seats[0] = { ...input.seats[0], listMode: "keep", listId: withRecorded.id, listText: "", tacticCardIds: [] };
    await expectRejected(input, /exactly two/);
  });

  it("the database itself refuses a card from another handbook", async () => {
    const [row] = await db.select().from(schema.lists).where(eq(schema.lists.handbookYear, "2025-26")).limit(1);
    await expect(
      db
        .update(schema.lists)
        .set({ tacticCard1Id: card("Smokescreen"), tacticCard2Id: card("Master the Paths") })
        .where(eq(schema.lists.id, row.id)),
    ).rejects.toThrow();
  });
});

describe("saveListAction", () => {
  const importedList = async () =>
    (await db.select().from(schema.lists)).find(
      (l) => l.handbookYear === "2025-26" && l.tacticCard1Id !== null && l.sourceKey.startsWith("list:"),
    )!;

  it("rejects cards from the wrong handbook, duplicates and the wrong number", async () => {
    const list = await importedList();
    const text = LIST;
    const attempts = [
      [card("Master the Paths"), card("Smokescreen")],
      [card("Master the Paths"), card("Master the Paths")],
      [card("Master the Paths")],
      [card("Master the Paths"), card("Restless Energy"), card("Scouting Force")],
    ];
    for (const ids of attempts) {
      expect((await saveListAction("csrf", list.id, text, false, ids)).ok).toBe(false);
    }
    const [after] = await db.select().from(schema.lists).where(eq(schema.lists.id, list.id));
    expect(after.name).toBe(list.name);
  });
});

describe("game page data", () => {
  it("includes the underdog rule and each card's three tactics", async () => {
    const [g12] = (await fetchGames(db)).filter((g) => g.gameNumber === 12);
    const detail = await fetchGameDetail(db, g12.id);
    expect(detail!.underdogRule).toBe("Must use Tangling Tendrils.");
    const seat = detail!.game.seats.find((s) => s.listId !== null)!;
    const cards = detail!.tacticCards.get(seat.listId!)!;
    expect(cards).toHaveLength(2);
    expect(cards[0].tactics.map((t) => t.tier)).toEqual(["affray", "strike", "domination"]);
    expect(cards[0].tactics.every((t) => t.condition.length > 0)).toBe(true);
  });

  it("has no underdog rule for a plan without one", async () => {
    const [g7] = (await fetchGames(db)).filter((g) => g.battleplan === "Bountiful Equinox");
    expect((await fetchGameDetail(db, g7.id))!.underdogRule).toBeNull();
  });
});

describe("usage tables", () => {
  const seat = (player: string, over: Partial<SeatView>): SeatView => ({
    playerId: player.length, player, faction: "Skaven", score: 50, isWinner: false, isFirst: false,
    listId: null, listName: null, listPoints: null, battleFormation: null, listMatchConfidence: "High",
    listMatchNotes: null, rulesSource: null, rulesSourceBasis: null, release: null, ...over,
  });
  let id = 1000;
  const view = (seats: [SeatView, SeatView], over: Partial<GameView> = {}): GameView => ({
    id: id++, gameNumber: 1, playedOn: "2026-01-01", recordedOn: null, mode: "standard", pointsLevel: 1000,
    handbookYear: "2025-26", battleplan: "Roots", battleplanMatchConfidence: "High", battleplanMatchNotes: null,
    firstPlayer: seats[0].player, firstPlayerSource: "BG Stats", notes: null, roundScoresSource: null,
    roundScoresNotes: null, hasRounds: false, hasRoundSplit: false, seats, ...over,
  });

  it("gives plans a first-player win rate and leaves uncertain plans out", () => {
    const games = [
      view([seat("A", { isFirst: true, isWinner: true }), seat("B", {})]),
      view([seat("A", { isFirst: true }), seat("B", { isWinner: true })]),
      view([seat("A", { isFirst: true, isWinner: true }), seat("B", {})], { battleplanMatchConfidence: "Medium" }),
      view([seat("A", {}), seat("B", { isWinner: true })], { battleplan: null, battleplanMatchConfidence: "None", firstPlayer: null }),
    ];
    const usage = battleplanUsage(games);
    expect(usage).toMatchObject({ n: 2, excluded: 2 });
    expect(usage.rows[0]).toMatchObject({ name: "Roots", used: 2, share: 1 });
    expect(usage.rows[0].record).toMatchObject({ n: 2, wins: 1, losses: 1, winRate: 0.5 });
  });

  it("counts inferred first players and keeps a plan with none known", () => {
    const usage = battleplanUsage([
      view([seat("A", { isFirst: true, isWinner: true }), seat("B", {})], { firstPlayerSource: "Chat (inferred)" }),
      view([seat("A", { isWinner: true }), seat("B", {})], { firstPlayer: null }),
    ]);
    expect(usage.inferredFirst).toBe(1);
    expect(usage.rows[0]).toMatchObject({ used: 2 });
    expect(usage.rows[0].record.n).toBe(1);
  });

  it("counts card use, High-confidence lists only, without same-card mirrors in the record", () => {
    const cards = new Map([[1, ["X", "Y"]], [2, ["X", "Z"]], [3, ["Q", "R"]]]);
    const usage = tacticCardUsage(
      [
        view([seat("A", { listId: 1, isWinner: true }), seat("B", { listId: 2 })]),
        view([seat("A", { listId: 1, isWinner: true }), seat("B", { listId: 3, listMatchConfidence: "Medium" })]),
      ],
      cards,
    );
    expect(usage).toMatchObject({ n: 3, excluded: 1, mirrorGames: 1 });
    const x = usage.rows.find((row) => row.name === "X")!;
    expect(x.used).toBe(3);
    expect(x.record).toMatchObject({ n: 1, wins: 1 });
    expect(usage.rows.find((row) => row.name === "Q")).toBeUndefined();
    expect(usage.rows.find((row) => row.name === "Y")!.record).toMatchObject({ n: 2, wins: 2 });
  });
});
