import { describe, expect, it } from "vitest";
import { buildAttention } from "./attention";
import { firstPlayerConfidence } from "./confidence";
import {
  activeFilterCount,
  applyGameFilters,
  filterOptions,
  filtersToQuery,
  gameMargin,
  parseGameFilters,
  sortGames,
  sortHref,
} from "./game-filters";
import type { GameView, SeatView } from "./games";
import { winnerLabel } from "./games";
import { buildRoundSeries, niceMax, scaleY } from "./round-chart";

const seat = (over: Partial<SeatView>): SeatView => ({
  playerId: 1,
  player: "Kurt",
  faction: "Sons of Behemat",
  score: 50,
  isWinner: false,
  isFirst: false,
  listId: 1,
  listName: "Big Lads",
  listPoints: 2000,
  battleFormation: null,
  listMatchConfidence: "High",
  listMatchNotes: "",
  rulesSource: "index",
  rulesSourceBasis: "date_comparison",
  release: null,
  ...over,
});

const game = (over: Partial<GameView>): GameView => ({
  id: 1,
  gameNumber: 1,
  playedOn: "2026-01-10",
  recordedOn: null,
  mode: "standard",
  pointsLevel: 2000,
  handbookYear: "2025-26",
  battleplan: "Roiling Roots",
  battleplanMatchConfidence: "High",
  battleplanMatchNotes: "",
  firstPlayer: "Kurt",
  firstPlayerSource: "BG Stats",
  notes: "",
  roundScoresSource: null,
  roundScoresNotes: null,
  hasRounds: true,
  hasRoundSplit: true,
  seats: [
    seat({ isWinner: true, score: 60 }),
    seat({
      playerId: 2,
      player: "Matt",
      faction: "Soulblight Gravelords",
      listId: 2,
      listName: "Bones",
      score: 40,
      rulesSource: "battletome",
    }),
  ],
  ...over,
});

const g1 = game({});
const g2 = game({
  id: 2,
  gameNumber: 2,
  playedOn: "2026-03-01",
  pointsLevel: 1000,
  handbookYear: "2026-27",
  battleplan: null,
  battleplanMatchConfidence: "None",
  firstPlayer: "Thom",
  hasRounds: false,
  hasRoundSplit: false,
  notes: "Rematch after the Gatebreaker swap",
  seats: [
    seat({ playerId: 2, player: "Matt", faction: "Soulblight Gravelords", score: 55, listId: null, listName: null, listMatchConfidence: "None", rulesSource: "battletome" }),
    seat({ playerId: 3, player: "Thom", faction: "Stormcast Eternals", score: 55, listId: 3, listName: "Hexadrake", rulesSource: "battletome" }),
  ],
});
const spear = game({
  id: 3,
  gameNumber: null,
  playedOn: "2025-06-01",
  mode: "spearhead",
  pointsLevel: null,
  handbookYear: null,
  battleplan: null,
  battleplanMatchConfidence: null,
  firstPlayer: null,
  firstPlayerSource: null,
  hasRounds: false,
  hasRoundSplit: false,
  seats: [
    seat({ listId: null, listName: null, listMatchConfidence: null, rulesSource: null, score: null, isWinner: true }),
    seat({ playerId: 2, player: "Matt", faction: null, listId: null, listName: null, listMatchConfidence: null, rulesSource: null, score: null }),
  ],
});
const all = [g1, g2, spear];
const ids = (games: GameView[]) => games.map((g) => g.id);
const run = (params: Record<string, string>, text?: Map<number, string>) =>
  ids(applyGameFilters("aos", all, parseGameFilters(params), text));
const runSpearhead = (params: Record<string, string>) =>
  ids(applyGameFilters("spearhead", all, parseGameFilters(params)));

describe("URL filters", () => {
  it("ignores invalid values", () => {
    const filters = parseGameFilters({
      points: "999",
      from: "yesterday",
      lists: "maybe",
      sort: "bad",
      dir: "sideways",
    });
    expect(filters).toMatchObject({
      points: null,
      from: "",
      lists: null,
      sort: "date",
      dir: "desc",
    });
    expect(activeFilterCount(filters)).toBe(0);
  });

  it("round-trips through a clean query string", () => {
    const query = "q=gargant&player=Kurt&points=2000&sort=margin&dir=asc";
    const filters = parseGameFilters(Object.fromEntries(new URLSearchParams(query)));
    expect(filtersToQuery(filters)).toBe(query);
    expect(activeFilterCount(filters)).toBe(2);
  });

  it("leaves defaults out of the URL", () => {
    expect(filtersToQuery(parseGameFilters({ q: "", sort: "date", dir: "desc" }))).toBe("");
  });

  it("flips direction when sorting by the current column", () => {
    const filters = parseGameFilters({ sort: "points", dir: "desc" });
    expect(sortHref("aos", filters, "points")).toBe("/aos/games?sort=points&dir=asc");
    expect(sortHref("aos", filters, "plan")).toBe("/aos/games?sort=plan&dir=asc");
  });
});

describe("applyGameFilters", () => {
  it("filters by player", () => expect(run({ player: "Thom" })).toEqual([2]));
  it("takes the game from the path, never a mode in the query", () => {
    expect(run({ mode: "spearhead" })).toEqual([1, 2]);
    expect(runSpearhead({ mode: "standard" })).toEqual([3]);
  });
  it("filters by points", () => expect(run({ points: "1000" })).toEqual([2]));
  it("filters by handbook", () => expect(run({ handbook: "2025-26" })).toEqual([1]));
  it("filters by plan", () => expect(run({ plan: "Roiling Roots" })).toEqual([1]));
  it("filters by first player", () => expect(run({ first: "Thom" })).toEqual([2]));
  it("filters by winner within one game", () => {
    expect(run({ winner: "Kurt" })).toEqual([1]);
    expect(runSpearhead({ winner: "Kurt" })).toEqual([3]);
  });
  it("filters ties", () => expect(run({ winner: "Tie" })).toEqual([2]));

  it("applies player and faction to the same seat", () => {
    expect(run({ player: "Kurt", faction: "Soulblight Gravelords" })).toEqual([]);
    expect(run({ player: "Matt", faction: "Soulblight Gravelords" })).toEqual([1, 2]);
  });

  it("treats opponent as the other seat", () => {
    expect(run({ player: "Matt", opponent: "Thom" })).toEqual([2]);
    expect(run({ player: "Thom", opponent: "Kurt" })).toEqual([]);
  });

  it("includes both ends of a date range", () => {
    expect(run({ from: "2026-01-10", to: "2026-03-01" })).toEqual([1, 2]);
    expect(run({ to: "2026-01-09" })).toEqual([]);
    expect(runSpearhead({ to: "2026-01-09" })).toEqual([3]);
  });

  it("filters by has lists and has round scores", () => {
    expect(run({ lists: "no" })).toEqual([]);
    expect(runSpearhead({ lists: "no" })).toEqual([3]);
    expect(run({ rounds: "yes" })).toEqual([1]);
  });

  it("filters by rules source", () => expect(run({ rules: "index" })).toEqual([1]));

  it("lets admins search list names, units and notes, needing every word", () => {
    const text = new Map([[3, "Warstomper Mega-Gargant"]]);
    const admin = (q: string) => ids(applyGameFilters("aos", all, parseGameFilters({ q }), text, true));
    expect(admin("bones")).toEqual([1]);
    expect(admin("mega-gargant")).toEqual([2]);
    expect(admin("gatebreaker rematch")).toEqual([2]);
    expect(admin("gatebreaker bones")).toEqual([]);
    expect(run({ q: "mega-gargant" }, text)).toEqual([2]);
    expect(run({ q: "gatebreaker rematch" }, text)).toEqual([]);
  });
});

describe("sortGames", () => {
  it("sorts by date, newest first by default", () => {
    expect(ids(sortGames(all, "date", "desc"))).toEqual([2, 1, 3]);
  });

  it("keeps missing values last in both directions", () => {
    expect(ids(sortGames(all, "points", "asc"))).toEqual([2, 1, 3]);
    expect(ids(sortGames(all, "points", "desc"))).toEqual([1, 2, 3]);
    expect(sortGames(all, "plan", "desc").at(-1)!.battleplan).toBeNull();
  });

  it("calculates margins, with null for missing scores", () => {
    expect(gameMargin(g1)).toBe(20);
    expect(gameMargin(g2)).toBe(0);
    expect(gameMargin(spear)).toBeNull();
    expect(ids(sortGames(all, "margin", "desc"))).toEqual([1, 2, 3]);
  });
});

describe("filterOptions", () => {
  it("lists unique values and always offers Tie", () => {
    const options = filterOptions("aos", all);
    expect(options.players).toEqual(["Kurt", "Matt", "Thom"]);
    expect(options.points).toEqual([1000, 2000]);
    expect(options.winners.at(-1)).toBe("Tie");
    expect(winnerLabel(g2)).toBe("Tie");
  });
});

describe("firstPlayerConfidence", () => {
  it("is High when recorded in BG Stats", () => {
    expect(firstPlayerConfidence("Matt", "BG Stats").confidence).toBe("High");
  });

  it("is Medium with the source as the note when inferred", () => {
    expect(firstPlayerConfidence("Jonty", "Chat (inferred): report")).toEqual({
      confidence: "Medium",
      note: "Chat (inferred): report",
    });
  });

  it("is None when there is no first player", () => {
    expect(firstPlayerConfidence(null, null).confidence).toBe("None");
  });
});

describe("buildAttention", () => {
  const gaps = (games: GameView[], kind: string) =>
    buildAttention(games[0]?.mode === "spearhead" ? "spearhead" : "aos", games).find((s) => s.kind === kind)!.gaps;

  it("finds missing lists, plans and rounds in standard games", () => {
    expect(gaps(all, "missing_list").map((g) => g.subject)).toEqual(["Matt"]);
    expect(gaps(all, "missing_plan").map((g) => g.gameId)).toEqual([2]);
    expect(gaps(all, "missing_rounds").map((g) => g.gameId)).toEqual([2]);
  });

  it("does not treat absent Spearhead lists, plans or rounds as gaps", () => {
    for (const kind of ["missing_list", "missing_plan", "missing_rounds"]) {
      expect(gaps([spear], kind)).toEqual([]);
    }
  });

  it("reports real Spearhead gaps", () => {
    expect(gaps([spear], "spearhead_no_scores")).toHaveLength(1);
    expect(gaps([spear], "spearhead_no_faction").map((g) => g.subject)).toEqual(["Matt"]);
    expect(gaps([spear], "spearhead_no_first_player")).toHaveLength(1);
  });

  it("finds uncertain matches with their notes", () => {
    const uncertain = game({
      battleplanMatchConfidence: "Low",
      battleplanMatchNotes: "Text only",
      firstPlayerSource: "Chat (inferred)",
      hasRoundSplit: false,
      roundScoresNotes: "Totals only",
      seats: [seat({ listMatchConfidence: "Medium", listMatchNotes: "Likely" })],
    });
    expect(gaps([uncertain], "uncertain_list")[0]).toMatchObject({ confidence: "Medium", note: "Likely" });
    expect(gaps([uncertain], "uncertain_plan")[0]).toMatchObject({ confidence: "Low", note: "Text only" });
    expect(gaps([uncertain], "uncertain_first_player")).toHaveLength(1);
    expect(gaps([uncertain], "partial_rounds")[0].note).toBe("Totals only");
  });

  it("reports nothing for a complete game", () => {
    expect(buildAttention("aos", [g1]).flatMap((s) => s.gaps)).toEqual([]);
  });
});

describe("round chart maths", () => {
  const rows = [
    { player: "Matt", round: 2, objectives: 10, tactics: 5, total: 15 },
    { player: "Matt", round: 1, objectives: 5, tactics: 5, total: 10 },
    { player: "Kurt", round: 1, objectives: null, tactics: null, total: 8 },
  ];

  it("orders rounds and calculates the running score", () => {
    const [matt, kurt] = buildRoundSeries(["Matt", "Kurt"], rows);
    expect(matt.points.map((p) => p.running)).toEqual([10, 25]);
    expect(kurt.points[0]).toMatchObject({ objectives: null, running: 8 });
  });

  it("drops players with no rounds", () => {
    expect(buildRoundSeries(["Jonty"], rows)).toEqual([]);
  });

  it("rounds axis maximums up", () => {
    expect(niceMax(17, 5)).toBe(20);
    expect(niceMax(20, 5)).toBe(20);
    expect(niceMax(0, 10)).toBe(10);
  });

  it("maps values onto the axis", () => {
    expect(scaleY(0, 20, 10, 110)).toBe(110);
    expect(scaleY(20, 20, 10, 110)).toBe(10);
    expect(scaleY(10, 20, 10, 110)).toBe(60);
  });
});
