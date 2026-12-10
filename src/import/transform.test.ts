import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";
import {
  normalisePlayerName,
  normaliseTactics,
  parseEnhancement,
  parsePointsLevel,
  parseScore,
  resolveFaction,
} from "./normalise";
import { readImportSources as readSources } from "./read-sources";
import { formatSummary, hasErrors } from "./report";
import { buildImport, calculateListPoints } from "./transform";
import type { ImportList, ImportSources } from "./types";

const data = buildImport(readSources());
const league = (n: number) => data.games.find((g) => g.gameNumber === n)!;
const spearhead = data.games.filter((g) => g.mode === "spearhead");

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, commas, CRLF and a BOM", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n')).toEqual([
      { a: "x, y", b: 'say "hi"' },
    ]);
  });

  it("keeps blank fields and skips blank lines", () => {
    expect(parseCsv("a,b\n1,\n\n")).toEqual([{ a: "1", b: "" }]);
  });
});

describe("normalisation", () => {
  it("trims player names", () => {
    expect(normalisePlayerName("Thom ")).toBe("Thom");
  });

  it.each([
    ["Helmsmiths of Hashut", "Helsmiths of Hashut"],
    ["Helsmiths of Hashut", "Helsmiths of Hashut"],
    ["Hedonites of Slannesh", "Hedonites of Slaanesh"],
    ["Hedonites of Slanesh", "Hedonites of Slaanesh"],
    ["Lumineth Realm Lords", "Lumineth Realm-lords"],
    ["Khadron Overlords", "Kharadron Overlords"],
    ["OBR - Mortisan Elite", "Ossiarch Bonereapers"],
    ["Stormcast - Yndrasta", "Stormcast Eternals"],
    ["Skaven - Gnawpack", "Skaven"],
  ])("resolves %s to %s", (raw, expected) => {
    expect(resolveFaction(raw)).toBe(expected);
  });

  it("returns null for missing or unknown factions", () => {
    expect(resolveFaction("undefined")).toBeNull();
    expect(resolveFaction("")).toBeNull();
    expect(resolveFaction("Not A Faction")).toBeNull();
  });

  it("parses scores strictly", () => {
    expect(parseScore("61")).toBe(61);
    expect(parseScore(" 7 ")).toBe(7);
    expect(parseScore("0")).toBe(0);
    expect(parseScore("")).toBeNull();
    expect(parseScore("12a")).toBeNull();
    expect(parseScore(undefined)).toBeNull();
  });

  it("parses only valid points levels", () => {
    expect(parsePointsLevel("1250 Points")).toBe(1250);
    expect(parsePointsLevel("1750 Points")).toBeNull();
  });

  it("extracts an embedded enhancement cost already counted in the unit", () => {
    expect(
      parseEnhancement({ name: "Loontouched - (20) Points", points: null }),
    ).toEqual({ name: "Loontouched", points: 20, includedInUnitPoints: true });
    expect(parseEnhancement({ name: "Silver Wand", points: 20 })).toEqual({
      name: "Silver Wand",
      points: 20,
      includedInUnitPoints: false,
    });
  });

  it("rejoins a split tactic and leaves spelling to the aliases", () => {
    expect(
      normaliseTactics(["Intercept", "Recover", "Master The Paths"]),
    ).toEqual({
      tactics: ["Intercept and Recover", "Master The Paths"],
      repaired: true,
    });
    expect(normaliseTactics(["Restless Energy"]).repaired).toBe(false);
  });
});

describe("calculateListPoints", () => {
  const base = {
    factionTerrainPoints: null,
    battleFormationPoints: null,
    manifestationLorePoints: null,
  };
  const unit = {
    position: 0,
    regimentIndex: 0,
    regimentName: "General's Regiment",
    name: "Unit",
    isGeneral: false,
    isReinforced: false,
    kind: "unit" as const,
  };

  it("sums units, enhancements, terrain, formation and lore", () => {
    const list = {
      ...base,
      factionTerrainPoints: 20,
      battleFormationPoints: 10,
      manifestationLorePoints: 30,
      units: [
        {
          ...unit,
          points: 100,
          enhancements: [
            { name: "E", points: 5, includedInUnitPoints: false },
          ],
        },
      ],
    } as unknown as ImportList;
    expect(calculateListPoints(list)).toBe(165);
  });

  it("does not double count embedded enhancement costs", () => {
    const list = {
      ...base,
      units: [
        {
          ...unit,
          points: 110,
          enhancements: [
            { name: "E", points: 20, includedInUnitPoints: true },
          ],
        },
      ],
    } as unknown as ImportList;
    expect(calculateListPoints(list)).toBe(110);
  });

  it("counts a Regiment of Renown once, with uncosted members", () => {
    const list = {
      ...base,
      units: [
        { ...unit, kind: "renown_regiment", points: 410, enhancements: [] },
        { ...unit, kind: "renown_unit", points: null, enhancements: [] },
      ],
    } as unknown as ImportList;
    expect(calculateListPoints(list)).toBe(410);
  });
});

describe("buildImport on the real data", () => {
  it("imports every game with no validation failures", () => {
    expect(data.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(hasErrors(data)).toBe(false);
    expect(data.games.filter((g) => g.mode === "standard")).toHaveLength(20);
    expect(spearhead).toHaveLength(79);
  });

  it("reports the known data repairs as warnings", () => {
    const codes = data.issues.map((i) => `${i.code}:${i.where}`);
    expect(codes).toContain("tactics_repaired:Game 1 (Matt)");
    expect(codes.filter((c) => c.startsWith("missing_faction"))).toHaveLength(2);
  });

  it("trims names and keeps the stand-in as its own profile", () => {
    const names = data.players.map((p) => p.name);
    expect(names).toContain("Thom");
    expect(names).not.toContain("Thom ");
    const standIn = data.players.find((p) => p.name === "Matt (Thom)")!;
    expect(standIn).toMatchObject({ isStandIn: true, isLeagueMember: false });
    expect(data.players.filter((p) => p.isLeagueMember)).toHaveLength(4);
  });

  it("normalises factions but keeps the recorded spelling", () => {
    const jonty = league(2).players.find((p) => p.player === "Jonty")!;
    expect(jonty.faction).toBe("Helsmiths of Hashut");
    expect(jonty.recordedFaction).toBe("Helmsmiths of Hashut");
  });

  it("corrects the played date of game 13 and keeps the recorded date", () => {
    expect(league(13).playedOn).toBe("2026-03-23");
    expect(league(13).recordedOn).toBe("2026-03-24");
    expect(league(12).recordedOn).toBeNull();
  });

  it("has round scores for 15 of 20 games, 5 rounds per player", () => {
    const withRounds = data.games.filter((g) => g.rounds.length > 0);
    expect(withRounds).toHaveLength(15);
    expect(withRounds.every((g) => g.rounds.length === 10)).toBe(true);
  });

  it("makes every round total equal the final score", () => {
    for (const game of data.games.filter((g) => g.rounds.length > 0)) {
      for (const seat of game.players) {
        const sum = game.rounds
          .filter((r) => r.player === seat.player)
          .reduce((n, r) => n + r.total, 0);
        expect(sum).toBe(seat.score);
      }
    }
  });

  it("stores game 16 as round totals with no objective or tactic split", () => {
    expect(league(16).rounds).toHaveLength(10);
    expect(
      league(16).rounds.every((r) => r.objectives === null && r.tactics === null),
    ).toBe(true);
  });

  it("makes every list's parts equal its stated points", () => {
    expect(data.lists).toHaveLength(37);
    for (const list of data.lists) {
      expect(calculateListPoints(list), list.name).toBe(list.points);
    }
  });

  it("reuses one list row when the same posted list is played twice", () => {
    const key = (n: number, player: string) =>
      league(n).players.find((p) => p.player === player)!.listKey;
    expect(key(5, "Jonty")).toBe(key(6, "Jonty"));
    expect(key(12, "Matt")).toBe(key(13, "Matt"));
    const hoh = data.lists.find((l) => l.sourceKey === key(5, "Jonty"))!;
    expect(hoh.tactics.map((t) => t.tactic)).toEqual([
      "Master the Paths",
      "Intercept and Recover",
    ]);
  });

  it("preserves match confidence and notes exactly", () => {
    const sources = readSources();
    for (const raw of sources.matched) {
      const game = league(raw.game_no);
      expect(game.battleplanMatchConfidence).toBe(raw.battle_plan.match_confidence);
      expect(game.battleplanMatchNotes).toBe(raw.battle_plan.notes);
      expect(game.firstPlayerSource).toBe(raw.first_player_source);
      for (const seat of raw.players) {
        const out = game.players.find((p) => p.player === seat.player.trim())!;
        expect(out.listMatchConfidence).toBe(seat.match_confidence);
        expect(out.listMatchNotes).toBe(seat.notes);
      }
    }
    const rows = parseCsv(sources.csvText);
    rows.forEach((row, i) => {
      expect(league(i + 1).notes).toBe(row.match_notes);
      expect(league(i + 1).roundScoresNotes ?? "").toBe(row.round_scores_notes);
    });
  });

  it("leaves a player with no list unlinked at None confidence", () => {
    const jonty = league(4).players.find((p) => p.player === "Jonty")!;
    expect(jonty.listKey).toBeNull();
    expect(jonty.listMatchConfidence).toBe("None");
  });

  it("records a tie with no winner", () => {
    expect(league(8).players.every((p) => !p.isWinner)).toBe(true);
    expect(league(8).players.map((p) => p.score)).toEqual([55, 55]);
  });

  it("imports tactics scored by round", () => {
    expect(league(20).tacticsScored).toHaveLength(5);
    expect(league(20).tacticsScored).toContainEqual({
      player: "Matt",
      tactic: "Siege of Ashes",
      round: 2,
    });
  });

  it("imports Spearhead games with no lists or rounds", () => {
    for (const game of spearhead) {
      expect(game.rounds).toEqual([]);
      expect(game.players.every((p) => p.listKey === null)).toBe(true);
      expect(game.players).toHaveLength(2);
    }
  });

  it("takes the Spearhead first player only from startPlayer flags", () => {
    expect(spearhead.filter((g) => g.firstPlayer)).toHaveLength(26);
    for (const game of spearhead) {
      const flagged = game.players.filter((p) => p.isFirst);
      expect(flagged.map((p) => p.player)).toEqual(
        game.firstPlayer ? [game.firstPlayer] : [],
      );
      expect(game.firstPlayerSource).toBe(game.firstPlayer ? "BG Stats" : null);
    }
  });

  it("keeps blank Spearhead scores as null, not zero", () => {
    const blank = spearhead.filter((g) =>
      g.players.every((p) => p.score === null),
    );
    expect(blank).toHaveLength(13);
    expect(blank.every((g) => g.players.some((p) => p.isWinner))).toBe(true);
  });

  it("imports rules sources, with both game 18 lists as manual", () => {
    expect(data.factionReleases).toHaveLength(10);
    for (const seat of league(18).players) {
      expect(seat).toMatchObject({
        rulesSource: "battletome",
        rulesSourceBasis: "manual",
      });
    }
    const seats = data.games
      .filter((g) => g.mode === "standard")
      .flatMap((g) => g.players);
    expect(seats.filter((p) => p.rulesSourceBasis === "manual")).toHaveLength(2);
    expect(
      seats.filter((p) => p.listKey && p.rulesSource === "index"),
    ).toHaveLength(9);
    expect(
      seats.filter((p) => p.listKey && p.rulesSource === "battletome"),
    ).toHaveLength(30);
  });

  it("uses one canonical Hedonites spelling", () => {
    const thom = league(18).players.find((p) => p.player === "Thom")!;
    expect(thom.faction).toBe("Hedonites of Slaanesh");
    const names = data.games.flatMap((g) => g.players.map((p) => p.faction));
    expect(names).not.toContain("Hedonites of Slannesh");
    expect(names).not.toContain("Hedonites of Slanesh");
  });

  it("gives Spearhead games no rules source", () => {
    expect(
      spearhead.flatMap((g) => g.players).every((p) => p.rulesSource === null),
    ).toBe(true);
  });

  it("computes the rules source when the file has none", () => {
    const sources = readSources();
    const seat = sources.matched[1].players.find((p) => p.player === "Kurt")!;
    delete seat.rules_source;
    delete seat.rules_source_basis;
    const kurt = buildImport(sources)
      .games.find((g) => g.gameNumber === 2)!
      .players.find((p) => p.player === "Kurt")!;
    expect(kurt).toMatchObject({
      rulesSource: "index",
      rulesSourceBasis: "date_comparison",
    });
  });

  it("produces the same output every time", () => {
    expect(buildImport(readSources())).toEqual(data);
  });
});

describe("validation failures", () => {
  const codesFor = (mutate: (s: ImportSources) => void) => {
    const sources = readSources();
    mutate(sources);
    const result = buildImport(sources);
    return result.issues
      .filter((i) => i.severity === "error")
      .map((i) => i.code);
  };

  it("reads season trackers, which are optional, and flags bad ones", () => {
    const sources = readSources();
    const season = (year: string) => sources.reference.handbooks.find((h) => h.season === year)!;
    expect(season("2026-27").season_trackers?.map((t) => t.key)).toEqual(["fury_level", "rage_dice"]);
    expect(season("2025-26").season_trackers).toBeUndefined();
    expect(hasErrors(buildImport(sources))).toBe(false);
    expect(
      codesFor((s) => {
        s.reference.handbooks.find((h) => h.season === "2026-27")!.season_trackers!.push({ key: "fury_level", name: "Again", min: 0, max: 7 });
      }),
    ).toContain("reference_duplicate");
    expect(
      codesFor((s) => {
        s.reference.handbooks.find((h) => h.season === "2026-27")!.season_trackers![0].max = -1;
      }),
    ).toContain("reference_tracker");
    expect(
      codesFor((s) => {
        s.reference.handbooks[0].season_trackers = [{ key: "command_points", name: "CP", min: 0, max: 5 }];
      }),
    ).toContain("reference_tracker");
    expect(
      codesFor((s) => {
        s.reference.handbooks.find((h) => h.season === "2026-27")!.season_trackers![1].round_start_from = "missing";
      }),
    ).toContain("reference_tracker");
  });

  it("flags round totals that differ from the final score", () => {
    expect(
      codesFor((s) => {
        s.matched[0].round_scores!.players[0].rounds[0].total += 1;
      }),
    ).toContain("round_total");
  });

  it("flags list points that differ from the sum of parts", () => {
    expect(
      codesFor((s) => {
        s.matched[0].players[0].list!.points += 10;
      }),
    ).toContain("list_points");
  });

  it("flags unknown factions", () => {
    expect(
      codesFor((s) => {
        s.csvText = s.csvText.replace("Gloomspite Gitz", "Made Up Faction");
      }),
    ).toContain("unknown_faction");
  });

  it("flags a CSV and JSON that do not line up", () => {
    expect(
      codesFor((s) => {
        s.matched.pop();
      }),
    ).toContain("join_count");
  });

  it("flags a date-based rules source that contradicts the release date", () => {
    expect(
      codesFor((s) => {
        s.matched[1].players.find((p) => p.player === "Kurt")!.rules_source =
          "battletome";
      }),
    ).toContain("rules_source_date");
  });

  it("flags a CSV rules source that differs from the JSON", () => {
    expect(
      codesFor((s) => {
        const seat = s.matched[1].players.find((p) => p.player === "Kurt")!;
        seat.rules_source = "battletome";
        seat.rules_source_basis = "manual";
      }),
    ).toContain("rules_source_join");
  });

  it("includes failures in the printed summary", () => {
    const sources = readSources();
    sources.matched[0].players[0].list!.points += 10;
    const summary = formatSummary(buildImport(sources));
    expect(summary).toContain("[list_points] Game 1 (Thom)");
  });
});
