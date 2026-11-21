import { defaultRulesSource, type FactionRelease } from "../lib/rules-source";
import { parseCsv } from "./csv";
import {
  FACTIONS,
  LEAGUE_MEMBERS,
  STAND_IN_PLAYERS,
  isMissingFaction,
  normalisePlayerName,
  normaliseTactics,
  parseEnhancement,
  parsePointsLevel,
  parseScore,
  regimentIndex,
  resolveFaction,
} from "./normalise";
import type {
  ImportData,
  ImportGame,
  ImportGamePlayer,
  ImportList,
  ImportRound,
  ImportSources,
  ImportUnit,
  RawBgStats,
  RawList,
  RawMatchedGame,
  RawRoundPlayer,
  ValidationIssue,
} from "./types";

export const SPEARHEAD_GAME_ID = 70;
export const LEAGUE_SOURCE = "AoS_plays_with_lists.csv + AoS_lists_matched.json";
export const SPEARHEAD_SOURCE = "BGStatsExport.json";

/** Game 13 is recorded on 24 Mar 2026 but was played on the evening of 23 Mar. */
const PLAYED_ON_CORRECTIONS: Record<number, string> = { 13: "2026-03-23" };

/** Sums every costed part of a list, without counting any cost twice. */
export function calculateListPoints(list: ImportList): number {
  const units = list.units.reduce((sum, unit) => {
    const enhancements = unit.enhancements.reduce(
      (s, e) => s + (e.includedInUnitPoints ? 0 : (e.points ?? 0)),
      0,
    );
    return sum + (unit.points ?? 0) + enhancements;
  }, 0);
  return (
    units +
    (list.factionTerrainPoints ?? 0) +
    (list.battleFormationPoints ?? 0) +
    (list.manifestationLorePoints ?? 0)
  );
}

function buildUnits(raw: RawList, where: string, issues: ValidationIssue[]) {
  const units: ImportUnit[] = [];
  let highestIndex = 0;

  for (const regiment of raw.regiments) {
    const index = regimentIndex(regiment.name);
    if (index === null) {
      issues.push({
        severity: "error",
        code: "unknown_regiment",
        where,
        message: `Unrecognised regiment "${regiment.name}"`,
      });
      continue;
    }
    highestIndex = Math.max(highestIndex, index);
    for (const unit of regiment.units) {
      units.push({
        position: units.length,
        regimentIndex: index,
        regimentName: regiment.name,
        name: unit.name,
        points: unit.points,
        isGeneral: unit.general,
        isReinforced: unit.reinforced,
        kind: "unit",
        enhancements: unit.enhancements.map(parseEnhancement),
      });
    }
  }

  for (const renown of raw.regiments_of_renown ?? []) {
    highestIndex += 1;
    const base = {
      regimentIndex: highestIndex,
      regimentName: "Regiments of Renown",
      isGeneral: false,
      isReinforced: false,
      enhancements: [],
    };
    units.push({
      ...base,
      position: units.length,
      name: renown.name,
      points: renown.points,
      kind: "renown_regiment",
    });
    for (const name of renown.units) {
      units.push({
        ...base,
        position: units.length,
        name,
        points: null,
        kind: "renown_unit",
      });
    }
  }
  return units;
}

function buildList(
  raw: RawList,
  where: string,
  issues: ValidationIssue[],
): ImportList {
  const faction = resolveFaction(raw.faction);
  if (!faction) {
    issues.push({
      severity: "error",
      code: "unknown_faction",
      where,
      message: `Unrecognised list faction "${raw.faction}"`,
    });
  }

  const { tactics, repaired } = normaliseTactics(raw.battle_tactics);
  if (repaired) {
    issues.push({
      severity: "warning",
      code: "tactics_repaired",
      where,
      message: `Battle tactics [${raw.battle_tactics.join(", ")}] stored as [${tactics.join(", ")}]`,
    });
  }

  const list: ImportList = {
    sourceKey: `list:${raw.posted}:${raw.name}`,
    name: raw.name,
    points: raw.points,
    postedAt: raw.posted,
    postedBy: raw.posted_by,
    sourceApp: raw.source,
    faction: faction ?? raw.faction,
    battleFormation: raw.battle_formation,
    battleFormationPoints: raw.battle_formation_points,
    armyOfRenown: raw.army_of_renown,
    spellLore: raw.spell_lore,
    prayerLore: raw.prayer_lore,
    manifestationLore: raw.manifestation_lore,
    manifestationLorePoints: raw.manifestation_lore_points,
    factionTerrain: raw.faction_terrain?.name ?? null,
    factionTerrainPoints: raw.faction_terrain?.points ?? null,
    drops: raw.drops,
    wounds: raw.wounds,
    handbookYear: raw.generals_handbook,
    units: buildUnits(raw, where, issues),
    tactics: tactics.map((tactic) => ({
      tactic,
      source: raw.battle_tactics_source ?? null,
    })),
  };

  const calculated = calculateListPoints(list);
  if (calculated !== list.points) {
    issues.push({
      severity: "error",
      code: "list_points",
      where,
      message: `List "${list.name}" states ${list.points} points but its parts sum to ${calculated}`,
    });
  }
  return list;
}

/** Adds a list, merging tactics when the same posted list is used again. */
function registerList(
  lists: Map<string, { list: ImportList; fingerprint: string }>,
  list: ImportList,
  where: string,
  issues: ValidationIssue[],
) {
  const fingerprint = JSON.stringify({ ...list, tactics: undefined });
  const existing = lists.get(list.sourceKey);
  if (!existing) {
    lists.set(list.sourceKey, { list, fingerprint });
    return;
  }
  if (existing.fingerprint !== fingerprint) {
    issues.push({
      severity: "error",
      code: "list_conflict",
      where,
      message: `List "${list.name}" appears twice with different contents`,
    });
  }
  for (const tactic of list.tactics) {
    if (!existing.list.tactics.some((t) => t.tactic === tactic.tactic)) {
      existing.list.tactics.push(tactic);
    }
  }
}

function buildRounds(
  game: RawMatchedGame,
  scores: Map<string, number | null>,
  where: string,
  issues: ValidationIssue[],
) {
  const rounds: ImportRound[] = [];
  const tacticsScored: ImportGame["tacticsScored"] = [];
  const fail = (code: string, message: string) =>
    issues.push({ severity: "error", code, where, message });

  for (const rawPlayer of game.round_scores?.players ?? []) {
    const player = normalisePlayerName(rawPlayer.player);
    const score = scores.get(player);
    if (score === undefined) {
      fail("round_player", `Round scores for unknown player "${player}"`);
      continue;
    }
    validateRounds(rawPlayer, player, score, fail);

    for (const round of rawPlayer.rounds) {
      rounds.push({
        player,
        round: round.round,
        objectives: round.objectives ?? null,
        tactics: round.battle_tactics ?? null,
        total: round.total,
      });
    }
    for (const [name, scoredIn] of Object.entries(
      rawPlayer.tactics_scored_by_round ?? {},
    )) {
      const { tactics } = normaliseTactics([name]);
      for (const round of scoredIn) {
        tacticsScored.push({ player, tactic: tactics[0], round });
      }
    }
  }
  return { rounds, tacticsScored };
}

function validateRounds(
  raw: RawRoundPlayer,
  player: string,
  score: number | null,
  fail: (code: string, message: string) => void,
) {
  const numbers = raw.rounds.map((r) => r.round).sort((a, b) => a - b);
  if (numbers.join() !== "1,2,3,4,5") {
    fail("round_numbers", `${player} has rounds [${numbers.join(", ")}]`);
  }
  const sum = raw.rounds.reduce((total, r) => total + r.total, 0);
  if (sum !== score) {
    fail("round_total", `${player} rounds sum to ${sum}, final score ${score}`);
  }
  for (const r of raw.rounds) {
    if (
      r.objectives !== undefined &&
      r.battle_tactics !== undefined &&
      r.objectives + r.battle_tactics !== r.total
    ) {
      fail(
        "round_split",
        `${player} round ${r.round}: ${r.objectives} objectives + ${r.battle_tactics} tactics is not ${r.total}`,
      );
    }
  }
  if (raw.tactics_scored_by_round) {
    for (const r of raw.rounds) {
      const cards = Object.values(raw.tactics_scored_by_round).filter((in_) =>
        in_.includes(r.round),
      ).length;
      if (r.battle_tactics !== undefined && cards * 5 !== r.battle_tactics) {
        fail(
          "tactics_scored",
          `${player} round ${r.round}: ${cards} tactics scored but ${r.battle_tactics} tactic VP`,
        );
      }
    }
  }
}

function buildLeagueGames(
  csvText: string,
  matched: RawMatchedGame[],
  lists: Map<string, { list: ImportList; fingerprint: string }>,
  releases: FactionRelease[],
  issues: ValidationIssue[],
): ImportGame[] {
  const byDate = <T extends { date: string }>(rows: T[]) =>
    rows
      .map((row, index) => ({ row, index }))
      .sort(
        (a, b) => a.row.date.localeCompare(b.row.date) || a.index - b.index,
      )
      .map(({ row }) => row);

  const csvRows = byDate(parseCsv(csvText) as ({ date: string } & Record<string, string>)[]);
  const jsonGames = byDate(matched);

  if (csvRows.length !== jsonGames.length) {
    issues.push({
      severity: "error",
      code: "join_count",
      where: "league games",
      message: `CSV has ${csvRows.length} games but JSON has ${jsonGames.length}`,
    });
  }

  const games: ImportGame[] = [];
  const count = Math.min(csvRows.length, jsonGames.length);

  for (let i = 0; i < count; i++) {
    const row = csvRows[i];
    const json = jsonGames[i];
    const where = `Game ${json.game_no}`;
    const fail = (code: string, message: string) =>
      issues.push({ severity: "error", code, where, message });

    if (row.date !== json.date) {
      fail("join_date", `CSV date ${row.date} does not match JSON ${json.date}`);
      continue;
    }

    const winner = normalisePlayerName(row.winner);
    const firstPlayer = normalisePlayerName(json.first_player);
    const seats = (["p1", "p2"] as const).map((seat) => {
      const player = normalisePlayerName(row[seat]);
      const recordedFaction = row[`${seat}_faction`];
      const faction = resolveFaction(recordedFaction);
      if (!faction) {
        fail("unknown_faction", `Unrecognised faction "${recordedFaction}"`);
      }
      const score = parseScore(row[`${seat}_score`]);
      if (score === null) {
        fail("bad_score", `${player} has score "${row[`${seat}_score`]}"`);
      }
      return { seat, player, recordedFaction, faction, score };
    });

    const jsonNames = json.players.map((p) => normalisePlayerName(p.player));
    if (seats.some((seat) => !jsonNames.includes(seat.player))) {
      fail("join_players", `CSV players do not match JSON [${jsonNames}]`);
      continue;
    }

    const [a, b] = seats;
    if (a.score !== null && b.score !== null) {
      const expected =
        a.score === b.score ? "Tie" : a.score > b.score ? a.player : b.player;
      if (expected !== winner) {
        fail("winner", `CSV winner ${winner} but the scores give ${expected}`);
      }
    }
    if (!jsonNames.includes(firstPlayer)) {
      fail("first_player", `First player ${firstPlayer} is not in this game`);
    }

    const playedOn = PLAYED_ON_CORRECTIONS[json.game_no] ?? json.date;
    const handbooks = new Set<string>();
    const players: ImportGamePlayer[] = seats.map((seat) => {
      const source = json.players.find(
        (p) => normalisePlayerName(p.player) === seat.player,
      )!;

      const canonical = source.faction_canonical
        ? resolveFaction(source.faction_canonical)
        : seat.faction;
      if (canonical !== seat.faction) {
        fail(
          "faction_canonical",
          `${seat.player}: faction_canonical "${source.faction_canonical}" does not match "${seat.recordedFaction}"`,
        );
      }

      const computed = defaultRulesSource(
        playedOn,
        canonical ?? seat.recordedFaction,
        releases,
        (message) =>
          issues.push({
            severity: "warning",
            code: "no_release_date",
            where: `${where} (${seat.player})`,
            message,
          }),
      );
      const rulesSource = source.rules_source ?? computed;
      const rulesSourceBasis = rulesSource
        ? (source.rules_source_basis ?? "date_comparison")
        : null;
      if (
        rulesSourceBasis === "date_comparison" &&
        computed &&
        rulesSource !== computed
      ) {
        fail(
          "rules_source_date",
          `${seat.player}: file says ${rulesSource} but the release date gives ${computed}`,
        );
      }
      const csvRulesSource = row[`${seat.seat}_rules_source`];
      if (csvRulesSource && csvRulesSource !== rulesSource) {
        fail(
          "rules_source_join",
          `${seat.player}: CSV says ${csvRulesSource} but JSON says ${rulesSource}`,
        );
      }

      let listKey: string | null = null;
      if (source.list) {
        const list = buildList(source.list, `${where} (${seat.player})`, issues);
        registerList(lists, list, where, issues);
        listKey = list.sourceKey;
        handbooks.add(list.handbookYear);
      }
      return {
        player: seat.player,
        faction: seat.faction,
        recordedFaction: seat.recordedFaction,
        score: seat.score,
        isWinner: seat.player === winner,
        isFirst: seat.player === firstPlayer,
        listKey,
        listMatchConfidence: source.match_confidence,
        listMatchNotes: source.notes,
        rulesSource,
        rulesSourceBasis,
      };
    });

    if (handbooks.size > 1) {
      fail("handbook", `Lists use different handbooks: ${[...handbooks]}`);
    }

    const scores = new Map(seats.map((s) => [s.player, s.score]));
    const { rounds, tacticsScored } = buildRounds(json, scores, where, issues);

    games.push({
      sourceKey: `league:${json.game_no}`,
      gameNumber: json.game_no,
      playedOn,
      recordedOn: playedOn !== json.date ? json.date : null,
      mode: "standard",
      pointsLevel: parsePointsLevel(row.board_points),
      handbookYear: [...handbooks][0] ?? null,
      battleplan: json.battle_plan.name,
      battleplanMatchConfidence: json.battle_plan.match_confidence,
      battleplanMatchNotes: json.battle_plan.notes,
      firstPlayer,
      firstPlayerSource: json.first_player_source,
      notes: row.match_notes,
      source: LEAGUE_SOURCE,
      roundScoresSource: row.round_scores_source || null,
      roundScoresNotes: json.round_scores?.notes ?? null,
      players,
      rounds,
      tacticsScored,
    });

    if (parsePointsLevel(row.board_points) === null) {
      fail("points_level", `Unrecognised points level "${row.board_points}"`);
    }
  }
  return games;
}

function buildSpearheadGames(
  bgStats: RawBgStats,
  issues: ValidationIssue[],
): ImportGame[] {
  const names = new Map(
    bgStats.players.map((p) => [p.id, normalisePlayerName(p.name)]),
  );

  return bgStats.plays
    .filter((play) => play.gameRefId === SPEARHEAD_GAME_ID)
    .sort(
      (a, b) =>
        a.playDate.localeCompare(b.playDate) || a.uuid.localeCompare(b.uuid),
    )
    .map((play) => {
      const ymd = String(play.playDateYmd);
      const playedOn = `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;
      const where = `Spearhead ${playedOn} (${play.uuid.slice(0, 8)})`;

      const players: ImportGamePlayer[] = play.playerScores.map((seat) => {
        const player = names.get(seat.playerRefId);
        if (!player) {
          issues.push({
            severity: "error",
            code: "unknown_player",
            where,
            message: `Unknown player id ${seat.playerRefId}`,
          });
        }
        const missing = isMissingFaction(seat.role);
        const faction = resolveFaction(seat.role);
        if (missing) {
          issues.push({
            severity: "warning",
            code: "missing_faction",
            where,
            message: `${player} has no faction recorded`,
          });
        } else if (!faction) {
          issues.push({
            severity: "error",
            code: "unknown_faction",
            where,
            message: `Unrecognised faction "${seat.role}"`,
          });
        }
        return {
          player: player ?? `Unknown ${seat.playerRefId}`,
          faction,
          recordedFaction: missing ? null : seat.role!,
          score: parseScore(seat.score),
          isWinner: seat.winner === true,
          isFirst: seat.startPlayer === true,
          listKey: null,
          listMatchConfidence: null,
          listMatchNotes: null,
          // Spearhead armies have their own rules, so neither source applies.
          rulesSource: null,
          rulesSourceBasis: null,
        };
      });

      const scored = players.filter((p) => p.score !== null);
      if (scored.length === players.length) {
        const top = Math.max(...scored.map((p) => p.score!));
        if (players.some((p) => p.isWinner && p.score !== top)) {
          issues.push({
            severity: "error",
            code: "winner",
            where,
            message: "Recorded winner does not have the highest score",
          });
        }
      }

      const firstPlayer = players.find((p) => p.isFirst)?.player ?? null;
      return {
        sourceKey: `bgstats:${play.uuid}`,
        gameNumber: null,
        playedOn,
        recordedOn: null,
        mode: "spearhead" as const,
        pointsLevel: null,
        handbookYear: null,
        battleplan: null,
        battleplanMatchConfidence: null,
        battleplanMatchNotes: null,
        firstPlayer,
        firstPlayerSource: firstPlayer ? "BG Stats" : null,
        notes: null,
        source: SPEARHEAD_SOURCE,
        roundScoresSource: null,
        roundScoresNotes: null,
        players,
        rounds: [],
        tacticsScored: [],
      };
    });
}

/** Turns the raw source files into a validated model. Touches no database. */
export function buildImport(sources: ImportSources): ImportData {
  const issues: ValidationIssue[] = [];
  const lists = new Map<string, { list: ImportList; fingerprint: string }>();

  const factionReleases = sources.releases.flatMap((release) => {
    const faction = resolveFaction(release.faction);
    if (!faction || !/^\d{4}-\d{2}-\d{2}$/.test(release.battletome_release)) {
      issues.push({
        severity: "error",
        code: "bad_release",
        where: "battletome_releases.json",
        message: `Invalid release: ${release.faction} ${release.battletome_release}`,
      });
      return [];
    }
    return [
      {
        faction,
        battletomeRelease: release.battletome_release,
        notes: release.notes,
        edition: release.edition,
      },
    ];
  });

  const league = buildLeagueGames(
    sources.csvText,
    sources.matched,
    lists,
    factionReleases,
    issues,
  );
  const spearhead = buildSpearheadGames(sources.bgStats, issues);
  const games = [...league, ...spearhead];

  const playerNames = [
    ...new Set(games.flatMap((g) => g.players.map((p) => p.player))),
  ].sort();

  const plans = new Map<string, { name: string; handbookYear: string }>();
  for (const game of games) {
    if (!game.battleplan) continue;
    if (!game.handbookYear) {
      issues.push({
        severity: "error",
        code: "handbook",
        where: game.sourceKey,
        message: `Battleplan ${game.battleplan} has no handbook year`,
      });
      continue;
    }
    plans.set(`${game.battleplan}|${game.handbookYear}`, {
      name: game.battleplan,
      handbookYear: game.handbookYear,
    });
  }

  return {
    players: playerNames.map((name) => ({
      name,
      isLeagueMember: LEAGUE_MEMBERS.includes(name),
      isStandIn: STAND_IN_PLAYERS.includes(name),
    })),
    factions: FACTIONS,
    factionReleases,
    battleplans: [...plans.values()],
    lists: [...lists.values()].map((entry) => entry.list),
    games,
    issues,
  };
}
