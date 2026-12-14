/**
 * The public API's response shapes. Every object here is built field by field
 * from an allowlist and never by spreading a source object, because the data
 * the site loads also carries admin-only details (match confidence and notes,
 * sources, inferred markers) that must never leave the server.
 * Adding a field is a deliberate change: add it here and to the key tests.
 */
import { lowConfidenceNotes, type DataNote } from "../confidence";
import { gamePath, type LeagueGame } from "../game-scope";
import { gameTitle, winnerLabel, type GameView, type RoundRow } from "../games";
import type { ArmyList } from "../armies/types";
import type { PlannedGameView } from "../planned/view";
import { allPerspectives, playersIn, type PlayerGame } from "../stats/scope";
import { tally } from "../stats/record";

export interface ApiSeat {
  player: string;
  faction: string | null;
  score: number | null;
  isWinner: boolean;
  wentFirst: boolean;
  rulesSource: "index" | "battletome" | null;
  listId: number | null;
  listName: string | null;
  listPoints: number | null;
  battleFormation: string | null;
}

export interface ApiRound {
  player: string;
  round: number;
  objectives: number | null;
  tactics: number | null;
  total: number;
}

export interface ApiGame {
  id: number;
  game: LeagueGame;
  gameNumber: number | null;
  title: string;
  playedOn: string;
  pointsLevel: number | null;
  handbook: string | null;
  battleplan: string | null;
  firstPlayer: string | null;
  /** The winner's name, or "Tie". */
  winner: string;
  /** split: objectives and tactics per round. totals: round totals only. none: no round scores recorded. */
  roundScoring: "split" | "totals" | "none";
  seats: ApiSeat[];
  rounds: ApiRound[];
  tacticsScored: { player: string; tactic: string; round: number }[];
  dataNotes: DataNote[];
  url: string;
}

export interface ApiUnit {
  name: string;
  points: number | null;
  isGeneral: boolean;
  isReinforced: boolean;
  /** unit, renown_regiment (a Regiment of Renown's header) or renown_unit. */
  kind: string;
  enhancements: { name: string; points: number | null }[];
  /** This entry is where the unit first appeared in the league. */
  firstAppearance: boolean;
}

export interface ApiList {
  id: number;
  player: string | null;
  faction: string;
  name: string;
  points: number;
  battleFormation: string | null;
  armyOfRenown: string | null;
  spellLore: string | null;
  prayerLore: string | null;
  manifestationLore: string | null;
  factionTerrain: string | null;
  battleTactics: string[];
  regiments: { name: string; units: ApiUnit[] }[];
  /** Ids of the public games it was played in. */
  games: number[];
}

export interface ApiRecord {
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface ApiPlayer extends ApiRecord {
  name: string;
  factions: { faction: string; games: number }[];
  firstGame: string | null;
  latestGame: string | null;
  url: string;
}

export interface ApiFaction extends ApiRecord {
  name: string;
  players: { player: string; games: number }[];
  url: string;
}

const absolute = (origin: string, path: string) => `${origin}${path}`;

function apiSeat(seat: GameView["seats"][number]): ApiSeat {
  return {
    player: seat.player,
    faction: seat.faction,
    score: seat.score,
    isWinner: seat.isWinner,
    wentFirst: seat.isFirst,
    rulesSource: seat.rulesSource,
    listId: seat.listId,
    listName: seat.listName,
    listPoints: seat.listPoints,
    battleFormation: seat.battleFormation,
  };
}

export function apiGame(
  game: GameView,
  scope: LeagueGame,
  rounds: RoundRow[],
  tacticsScored: { player: string; tactic: string; round: number }[],
  origin: string,
): ApiGame {
  return {
    id: game.id,
    game: scope,
    gameNumber: game.gameNumber,
    title: gameTitle(game),
    playedOn: game.playedOn,
    pointsLevel: game.pointsLevel,
    handbook: game.handbookYear,
    battleplan: game.battleplan,
    firstPlayer: game.firstPlayer,
    winner: winnerLabel(game),
    roundScoring: !game.hasRounds ? "none" : game.hasRoundSplit ? "split" : "totals",
    seats: game.seats.map(apiSeat),
    rounds: rounds.map((r) => ({ player: r.player, round: r.round, objectives: r.objectives, tactics: r.tactics, total: r.total })),
    tacticsScored: tacticsScored.map((t) => ({ player: t.player, tactic: t.tactic, round: t.round })),
    // The same short notes the game page shows for a Low match. Never the raw match notes.
    dataNotes: lowConfidenceNotes(game).map((n) => ({ subject: n.subject, note: n.note })),
    url: absolute(origin, gamePath(scope, `/games/${game.id}`)),
  };
}

export function apiList(list: ArmyList, games: number[]): ApiList {
  const regiments: ApiList["regiments"] = [];
  for (const unit of list.units) {
    let regiment = regiments.at(-1);
    if (!regiment || regiment.name !== unit.regimentName) {
      regiment = { name: unit.regimentName, units: [] };
      regiments.push(regiment);
    }
    regiment.units.push({
      name: unit.name,
      points: unit.points,
      isGeneral: unit.isGeneral,
      isReinforced: unit.isReinforced,
      kind: unit.kind,
      enhancements: unit.enhancements.map((e) => ({ name: e.name, points: e.points })),
      firstAppearance: unit.firstSeen,
    });
  }
  return {
    id: list.id,
    player: list.player,
    faction: list.faction,
    name: list.name,
    points: list.points,
    battleFormation: list.battleFormation,
    armyOfRenown: list.armyOfRenown,
    spellLore: list.spellLore,
    prayerLore: list.prayerLore,
    manifestationLore: list.manifestationLore,
    factionTerrain: list.factionTerrain,
    battleTactics: [...list.tactics],
    regiments,
    games: [...games].sort((a, b) => a - b),
  };
}

/** Which public games each list was played in. */
export function gamesByList(games: GameView[]): Map<number, number[]> {
  const byList = new Map<number, number[]>();
  for (const game of games) {
    for (const seat of game.seats) {
      if (seat.listId !== null) byList.set(seat.listId, [...(byList.get(seat.listId) ?? []), game.id]);
    }
  }
  return byList;
}

function record(scope: LeagueGame, entries: PlayerGame[]): ApiRecord {
  const t = tally(scope, "all", entries);
  return { games: t.n, wins: t.wins, draws: t.ties, losses: t.losses };
}

function counts(values: string[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const value of values) result.set(value, (result.get(value) ?? 0) + 1);
  return result;
}

const byName = (a: string, b: string) => a.localeCompare(b);

/** Everyone who played this game, in name order, with their record and armies. No ratings or rankings. */
export function apiPlayers(scope: LeagueGame, games: GameView[], origin: string): ApiPlayer[] {
  const entries = allPerspectives(scope, "all", games);
  return playersIn(scope, games).map((name) => {
    const mine = entries.filter((e) => e.seat.player === name);
    const dates = mine.map((e) => e.game.playedOn).sort();
    return {
      name,
      ...record(scope, mine),
      factions: [...counts(mine.flatMap((e) => (e.seat.faction ? [e.seat.faction] : [])))]
        .sort(([a], [b]) => byName(a, b))
        .map(([faction, n]) => ({ faction, games: n })),
      firstGame: dates[0] ?? null,
      latestGame: dates.at(-1) ?? null,
      url: absolute(origin, gamePath(scope, `/players/${encodeURIComponent(name)}`)),
    };
  });
}

/** Every faction played in this game, in name order. */
export function apiFactions(scope: LeagueGame, games: GameView[], origin: string): ApiFaction[] {
  const entries = allPerspectives(scope, "all", games).filter((e) => e.seat.faction !== null);
  const names = [...new Set(entries.map((e) => e.seat.faction!))].sort(byName);
  return names.map((name) => {
    const theirs = entries.filter((e) => e.seat.faction === name);
    return {
      name,
      ...record(scope, theirs),
      players: [...counts(theirs.map((e) => e.seat.player))]
        .sort(([a], [b]) => byName(a, b))
        .map(([player, n]) => ({ player, games: n })),
      url: absolute(origin, gamePath(scope, `/factions/${encodeURIComponent(name)}`)),
    };
  });
}

export interface ApiUpcoming {
  id: number;
  date: string;
  pointsLevel: number;
  handbook: string;
  status: "open" | "confirmed";
  battleplan: string | null;
  /** Both lists are locked, so they're public. Until then no list, faction or card is shared. */
  revealed: boolean;
  seats: {
    seat: number;
    player: string | null;
    locked: boolean;
    faction: string | null;
    battleTactics: string[];
    listText: string | null;
  }[];
  /** Scores and counters saved so far. Only once revealed. */
  progress: {
    scoring: string;
    firstPlayer: string | null;
    seats: {
      player: string | null;
      rounds: { round: number; objectives: number | null; tactics: number | null; total: number | null }[];
      tacticsScored: { tactic: string; round: number }[];
      counters: Record<string, number>;
    }[];
  } | null;
  url: string;
}

/** The planned game, from its gated view: lists only appear once both are revealed. */
export function apiUpcoming(view: PlannedGameView, cardNames: Record<number, string>, origin: string): ApiUpcoming | null {
  if (view.status !== "open" && view.status !== "confirmed") return null;
  const progress = view.revealed ? view.progress : null;
  return {
    id: view.id,
    date: view.scheduledOn,
    pointsLevel: view.pointsLevel,
    handbook: view.handbookYear,
    status: view.status,
    battleplan: view.battleplan,
    revealed: view.revealed,
    seats: view.seats.map((seat) => {
      const shown = view.revealed ? seat.revealed : null;
      return {
        seat: seat.seat,
        player: seat.player,
        locked: seat.locked,
        faction: shown?.faction ?? null,
        battleTactics: shown ? shown.cardIds.flatMap((id) => (cardNames[id] ? [cardNames[id]] : [])) : [],
        listText: shown?.listText ?? null,
      };
    }),
    progress: progress
      ? {
          scoring: progress.scoring,
          firstPlayer: view.seats.find((seat) => seat.playerId !== null && seat.playerId === progress.firstPlayerId)?.player ?? null,
          seats: progress.seats.map((seat, index) => ({
            player: view.seats[index]?.player ?? null,
            rounds: seat.rounds.map((r, round) => ({ round: round + 1, objectives: r.objectives, tactics: r.tactics, total: r.total })),
            tacticsScored: seat.tacticsScored.map((t) => ({ tactic: t.tactic, round: t.round })),
            counters: { ...seat.trackers },
          })),
        }
      : null,
    url: absolute(origin, `/aos/upcoming/${view.id}`),
  };
}
