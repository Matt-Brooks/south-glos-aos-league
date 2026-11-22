import { beforeAll, describe, expect, it, vi } from "vitest";
import { seededDb } from "../test/db";
import { usesLocalDb, type AppDb } from "../db";
import * as schema from "../db/schema";
import { parseCsv } from "../import/csv";
import { loadImport } from "../import/load";
import { readImportSources } from "../import/read-sources";
import { formatSummary } from "../import/report";
import { buildImport } from "../import/transform";
import { EXPORT_TABLES } from "./admin/export";
import { buildAttention, partitionGaps } from "./attention";
import { isCronAuthorised, runBackup, type BackupStore } from "./backup";
import type { GameView, SeatView } from "./games";
import { parseList } from "./list-parser";
import { eloHistory, expectedScore, updateElo } from "./stats/elo";
import { leagueStreaks, leagueTable } from "./stats/league";
import { factionProfile } from "./stats/profiles";
import { handbookYears, parseStatsFilters, statsHref, statsQuery } from "./stats/scope";
import { THEME_SCRIPT, isDarkTheme, parseTheme } from "./theme";

const seat = (player: string, score: number | null, over: Partial<SeatView> = {}): SeatView => ({
  playerId: player.length, player, faction: "Skaven", score, isWinner: false, isFirst: false,
  listId: null, listName: null, listPoints: null, battleFormation: null, listMatchConfidence: null,
  listMatchNotes: null, rulesSource: null, rulesSourceBasis: null, release: null, ...over,
});
let nextId = 1;
const game = (seats: SeatView[], over: Partial<GameView> = {}): GameView => ({
  id: nextId++, gameNumber: nextId, playedOn: "2026-01-01", recordedOn: null, mode: "standard",
  pointsLevel: 1000, handbookYear: "2025-26", battleplan: null, battleplanMatchConfidence: null,
  battleplanMatchNotes: null, firstPlayer: null, firstPlayerSource: null, notes: null,
  roundScoresSource: null, roundScoresNotes: null, hasRounds: false, hasRoundSplit: false, seats, ...over,
});

describe("stats edge cases", () => {
  it("keeps rating points zero-sum and treats a tie between equals as no change", () => {
    expect(expectedScore(1000, 1000)).toBe(0.5);
    expect(updateElo(1000, 1000, "tie")).toEqual([1000, 1000]);
    const [a, b] = updateElo(1200, 900, "loss");
    expect(a + b).toBeCloseTo(2100);
  });

  it("skips games that aren't two-player or involve an unlisted player", () => {
    const history = eloHistory("aos", 
      [game([seat("A", 1)]), game([seat("A", 2, { isWinner: true }), seat("Z", 1)])],
      ["A", "B"],
    );
    expect(history.steps).toHaveLength(1);
    expect(history.final.every((row) => row.rating === 1000 && row.n === 0)).toBe(true);
  });

  it("handles no games", () => {
    expect(leagueTable("aos", [])).toEqual([]);
    expect(leagueStreaks("aos", [])).toEqual([]);
    expect(handbookYears("aos", [])).toEqual([]);
    expect(eloHistory("aos", []).final).toEqual([]);
  });

  it("gives a player with no games a null win rate and sorts them last", () => {
    const table = leagueTable("aos", [game([seat("A", 2, { isWinner: true }), seat("B", 1)])], ["C", "B", "A"]);
    expect(table.map((row) => row.player)).toEqual(["A", "B", "C"]);
    expect(table[2].tally.winRate).toBeNull();
  });

  it("leaves mirror matches out of a faction's record", () => {
    const profile = factionProfile("aos", "Skaven", [
      game([seat("A", 2, { isWinner: true }), seat("B", 1)]),
      game([seat("A", 2, { isWinner: true }), seat("B", 1, { faction: "Seraphon" })]),
      game([seat("A", 2, { isWinner: true }), seat("B", 1, { faction: null })]),
    ]);
    expect(profile.mirrorGames).toBe(1);
    expect(profile.overall).toMatchObject({ n: 2, wins: 2 });
    expect(profile.byOpponentFaction.map((row) => row.key)).toContain("Not recorded");
  });

  it("reads filters from the URL and drops handbooks for Spearhead", () => {
    expect(parseStatsFilters("spearhead", { handbook: "2025-26" })).toEqual({ game: "spearhead", handbook: null });
    expect(parseStatsFilters("aos", { handbook: ["2026-27", "x"] })).toEqual({ game: "aos", handbook: "2026-27" });
    expect(parseStatsFilters("aos", { handbook: "<script>" }).handbook).toBeNull();
    expect(statsQuery({ game: "aos", handbook: null })).toBe("");
    expect(statsHref("/stats", { game: "spearhead", handbook: null })).toBe("/spearhead/stats");
  });
});

describe("importer edge cases", () => {
  const pg = seededDb();
  const data = buildImport(readImportSources());
  const codes = (mutate: (s: ReturnType<typeof readImportSources>) => void) => {
    const sources = structuredClone(readImportSources());
    mutate(sources);
    return buildImport(sources).issues.filter((i) => i.severity === "error").map((i) => i.code);
  };

  beforeAll(async () => {
  });

  it("parses a CSV whose last line has no newline", () => {
    expect(parseCsv("a,b\n1,2")).toEqual([{ a: "1", b: "2" }]);
    expect(parseCsv("")).toEqual([]);
  });

  it("rejects duplicates and missing tiers in the reference file", () => {
    expect(codes((s) => { s.reference.handbooks[0].battleplans[1].name = s.reference.handbooks[0].battleplans[0].name; })).toContain("reference_duplicate");
    expect(codes((s) => { s.reference.handbooks[0].battleplans[1].d6 = s.reference.handbooks[0].battleplans[0].d6; })).toContain("reference_duplicate");
    expect(codes((s) => { s.reference.handbooks[0].battle_tactic_cards[0].tactics.pop(); })).toContain("reference_tiers");
    expect(codes((s) => { s.reference.aliases.battle_tactic_cards.Typo = "Nothing"; })).toContain("reference_alias");
  });

  it("applies a corrected underdog rule and tactic from the file", async () => {
    const changed = structuredClone(data);
    const handbook = changed.reference.handbooks[0];
    handbook.battleplans[0].underdog_rule = "Corrected rule";
    handbook.battle_tactic_cards[0].tactics[0].condition_paraphrased = "Corrected condition";
    await loadImport(pg, changed);
    const plans = await pg.select().from(schema.battleplans);
    const tactics = await pg.select().from(schema.battleTactics);
    expect(plans.find((p) => p.name === handbook.battleplans[0].name)!.underdogRule).toBe("Corrected rule");
    expect(tactics.some((t) => t.condition === "Corrected condition")).toBe(true);
    await loadImport(pg, data);
    expect((await pg.select().from(schema.battleTactics)).some((t) => t.condition === "Corrected condition")).toBe(false);
  });

  it("removes an unused plan or card that left the file, and refuses a used card", async () => {
    const extra = structuredClone(data);
    extra.reference.handbooks[0].battleplans.push({ table: 3, d6: 1, name: "Temporary Plan", underdog_rule: null });
    const template = extra.reference.handbooks[0].battle_tactic_cards[0];
    extra.reference.handbooks[0].battle_tactic_cards.push({ ...template, name: "Temporary Card" });
    await loadImport(pg, extra);
    expect((await pg.select().from(schema.battleplans)).some((p) => p.name === "Temporary Plan")).toBe(true);
    await loadImport(pg, data);
    expect((await pg.select().from(schema.battleplans)).some((p) => p.name === "Temporary Plan")).toBe(false);
    expect((await pg.select().from(schema.battleTacticCards)).some((c) => c.name === "Temporary Card")).toBe(false);

    const dropped = structuredClone(data);
    const handbook = dropped.reference.handbooks[0];
    handbook.battle_tactic_cards = handbook.battle_tactic_cards.filter((c) => c.name !== "Master the Paths");
    await expect(loadImport(pg, dropped)).rejects.toThrow(/Master the Paths/);
  });

  it("summarises errors clearly", () => {
    const broken = structuredClone(data);
    broken.issues.push({ severity: "error", code: "unknown_battleplan", where: "Game 6", message: "Bad plan" });
    expect(formatSummary(broken)).toContain("[unknown_battleplan] Game 6: Bad plan");
  });

  it("nightly backup writes every table, then the manifest last", async () => {
    const written: { path: string; body: string; type: string }[] = [];
    const store: BackupStore = {
      put: async (path, body, type) => { written.push({ path, body, type }); },
    };
    const result = await runBackup(pg as unknown as AppDb, store, new Date("2026-11-23T03:00:00Z"));
    expect(result.folder).toBe("backups/2026-11-23");
    expect(written).toHaveLength(Object.keys(EXPORT_TABLES).length + 2);
    expect(written.at(-1)!.path).toBe("backups/2026-11-23/manifest.json");
    expect(JSON.parse(written.at(-1)!.body).rows.games).toBe(99);
    expect(JSON.parse(written[0].body).tables.games).toHaveLength(99);
    expect(written.some((file) => file.path.includes("login_attempts"))).toBe(false);
  });

  it("a failed upload leaves no manifest", async () => {
    const paths: string[] = [];
    const store: BackupStore = {
      put: vi.fn(async (path: string) => {
        if (path.endsWith("games.csv")) throw new Error("Upload failed");
        paths.push(path);
      }),
    };
    await expect(runBackup(pg as unknown as AppDb, store)).rejects.toThrow("Upload failed");
    expect(paths.some((path) => path.endsWith("manifest.json"))).toBe(false);
  });
});

describe("accepted unknown gaps", () => {
  it("keeps imported gaps out of the review list but still counts them", () => {
    const imported = game([seat("A", 2, { isWinner: true }), seat("B", 1)]);
    const recorded = game([seat("A", 2, { isWinner: true }), seat("B", 1)]);
    const sections = buildAttention("aos", [imported, recorded]);
    const all = sections.flatMap((section) => section.gaps);
    const { review, accepted } = partitionGaps(sections, (id) => id === imported.id);
    const reviewGaps = review.flatMap((section) => section.gaps);
    const acceptedGaps = accepted.flatMap((section) => section.gaps);
    expect(reviewGaps.length).toBeGreaterThan(0);
    expect(reviewGaps.every((gap) => gap.gameId === recorded.id)).toBe(true);
    expect(acceptedGaps.every((gap) => gap.gameId === imported.id)).toBe(true);
    expect(reviewGaps.length + acceptedGaps.length).toBe(all.length);
  });

  it("has nothing to review when every gap is accepted", () => {
    const sections = buildAttention("aos", [game([seat("A", 2), seat("B", 1)])]);
    expect(partitionGaps(sections, () => true).review).toEqual([]);
  });
});

describe("test database guard", () => {
  const dir = { PGLITE_DATA_DIR: ".e2e-db" };

  it("allows it in development and an opted-in local production build", () => {
    expect(usesLocalDb({ ...dir, NODE_ENV: "development" })).toBe(true);
    expect(usesLocalDb({ ...dir, NODE_ENV: "production", E2E_LOCAL_DB: "1" })).toBe(true);
  });

  it("refuses it in production and always on Vercel", () => {
    expect(usesLocalDb({ NODE_ENV: "development" })).toBe(false);
    expect(usesLocalDb({ ...dir, NODE_ENV: "production" })).toBe(false);
    expect(usesLocalDb({ ...dir, NODE_ENV: "production", E2E_LOCAL_DB: "1", VERCEL: "1" })).toBe(false);
    expect(usesLocalDb({ ...dir, NODE_ENV: "development", VERCEL: "1" })).toBe(false);
  });
});

describe("cron auth", () => {
  it("accepts only the exact bearer token and fails closed", () => {
    expect(isCronAuthorised("Bearer secret", "secret")).toBe(true);
    expect(isCronAuthorised("Bearer wrong", "secret")).toBe(false);
    expect(isCronAuthorised("secret", "secret")).toBe(false);
    expect(isCronAuthorised(null, "secret")).toBe(false);
    expect(isCronAuthorised("Bearer undefined", undefined)).toBe(false);
    expect(isCronAuthorised("Bearer ", "")).toBe(false);
  });
});

describe("parser edge cases", () => {
  const base = "Edge 100/1000 pts\nSkaven\nFormation\n";

  it("keeps stray bullets as unparsed rather than attaching them", () => {
    const beforeUnit = parseList(`${base}General's Regiment\n• General\nRats (100)`);
    expect(beforeUnit).toMatchObject({ ok: true, list: { unparsed: ["• General"] } });
    const terrain = parseList(`${base}General's Regiment\nRats (100)\nFaction Terrain\nWall\n• Odd`);
    expect(terrain).toMatchObject({ ok: true, list: { factionTerrain: "Wall", unparsed: ["• Odd"] } });
    const renown = parseList(`${base}Regiments of Renown\nNo points here`);
    expect(renown).toMatchObject({ ok: true, list: { unparsed: ["No points here"] } });
  });

  it("gives an auxiliary section its own regiment", () => {
    const result = parseList(`${base}General's Regiment\nRats (50)\nAuxiliary Units\nOgors (50)`);
    expect(result).toMatchObject({ ok: true, pointsMatch: true, list: { regimentCount: 2 } });
    if (result.ok) expect(result.list.units[1]).toMatchObject({ regimentName: "Auxiliary Units", regimentIndex: 1 });
  });

  it("copes with no formation line and identifies Sigdex", () => {
    const result = parseList("Edge 100/1000 pts\nSkaven\nDrops: 1\nGeneral's Regiment\nRats (100)\nCreated with Sigdex");
    expect(result).toMatchObject({ ok: true, list: { battleFormation: null, drops: 1, sourceApp: "Sigdex", unparsed: [] } });
  });
});

describe("theme", () => {
  it("follows the saved choice, then the system", () => {
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("nonsense")).toBe("system");
    expect(parseTheme(null)).toBe("system");
    expect(isDarkTheme("dark", false)).toBe(true);
    expect(isDarkTheme("light", true)).toBe(false);
    expect(isDarkTheme("system", true)).toBe(true);
    expect(isDarkTheme("system", false)).toBe(false);
  });

  it("has a valid pre-paint script", () => {
    expect(() => new Function(THEME_SCRIPT)).not.toThrow();
  });
});
