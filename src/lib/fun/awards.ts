import type { LeagueGame } from "../game-scope";
import type { PointsScope } from "../points-scope";
import { firstPlayerConfidence } from "../confidence";
import type { GameView, RoundRow } from "../games";
import { buildRoundGames, findComeback } from "../insight-cards/underdog";
import { playerStreaks } from "../stats/league";
import { byDateAscending, playerGames, playersIn, statsGames } from "../stats/scope";

export const TACTIC_MASTER_MIN_GAMES = 3;

export interface AwardInput {
  scope: LeagueGame;
  /** Required, like the game. Only games inside it count. */
  points: PointsScope;
  games: GameView[];
  roundsByGame: Map<number, RoundRow[]>;
}

export interface AwardHolder {
  player: string;
  value: number;
  /** The value in words, such as "128 VP". */
  label: string;
  /** Games behind this player's value. */
  n: number;
  note?: string;
  /** Extra detail shown only to admins. */
  adminNote?: string;
  gameId?: number;
}

export interface AwardResult {
  id: string;
  title: string;
  /** The exact rule, shown on tap. */
  rule: string;
  /** Everyone sharing the best value. Empty when nobody qualifies. */
  holders: AwardHolder[];
}

/** Players with a game inside the scope. */
const scopedPlayers = ({ scope, points, games }: AwardInput) =>
  playersIn(scope, statsGames(scope, points, games));

function topHolders(candidates: AwardHolder[]): AwardHolder[] {
  const eligible = candidates.filter((holder) => holder.value > 0);
  if (eligible.length === 0) return [];
  const best = Math.max(...eligible.map((holder) => holder.value));
  return eligible
    .filter((holder) => holder.value === best)
    .sort((a, b) => a.player.localeCompare(b.player));
}

/** Objective and tactic VP for each game with a full split for this player. */
function splitGames({ scope, points, games, roundsByGame }: AwardInput, player: string) {
  return playerGames(scope, points, games, player).flatMap(({ game }) => {
    const rows = (roundsByGame.get(game.id) ?? []).filter((row) => row.player === player);
    if (rows.length === 0 || rows.some((r) => r.objectives === null || r.tactics === null)) {
      return [];
    }
    return [{
      objectives: rows.reduce((sum, r) => sum + r.objectives!, 0),
      tactics: rows.reduce((sum, r) => sum + r.tactics!, 0),
    }];
  });
}

export function mostObjectivePoints(input: AwardInput): AwardResult {
  return {
    id: "objective-points",
    title: "Objective Holder",
    rule: "Most objective VP in total, across games that record the objective and tactic split.",
    holders: topHolders(
      scopedPlayers(input).map((player) => {
        const games = splitGames(input, player);
        const value = games.reduce((sum, game) => sum + game.objectives, 0);
        return { player, value, label: `${value} VP`, n: games.length };
      }),
    ),
  };
}

export function tacticMaster(input: AwardInput): AwardResult {
  return {
    id: "tactic-master",
    title: "Tactic Master",
    rule: `Highest average battle tactic VP per game, with at least ${TACTIC_MASTER_MIN_GAMES} games that record the objective and tactic split.`,
    holders: topHolders(
      scopedPlayers(input).flatMap((player) => {
        const games = splitGames(input, player);
        if (games.length < TACTIC_MASTER_MIN_GAMES) return [];
        const value = games.reduce((sum, game) => sum + game.tactics, 0) / games.length;
        return [{ player, value, label: `${value.toFixed(1)} VP a game`, n: games.length }];
      }),
    ),
  };
}

export function biggestComeback({ scope, points, games, roundsByGame }: AwardInput): AwardResult {
  const roundGames = buildRoundGames(scope, points, games, roundsByGame);
  const best = new Map<string, AwardHolder>();
  for (const game of roundGames) {
    const comeback = findComeback(game);
    if (!comeback) continue;
    const current = best.get(comeback.winner);
    if (current && current.value >= comeback.deficit) continue;
    best.set(comeback.winner, {
      player: comeback.winner,
      value: comeback.deficit,
      label: `${comeback.deficit} VP behind`,
      n: roundGames.filter((g) => g.a === comeback.winner || g.b === comeback.winner).length,
      note: `Trailed before round ${comeback.beforeRound} and beat ${comeback.loser}.`,
      gameId: comeback.gameId,
    });
  }
  return {
    id: "biggest-comeback",
    title: "Biggest Comeback",
    rule: "Largest deficit at the start of a round in a game the player went on to win. Needs all five rounds recorded.",
    holders: topHolders([...best.values()]),
  };
}

export function mostGamesFirst(input: AwardInput): AwardResult {
  const { scope, points, games } = input;
  return {
    id: "first-player",
    title: "First Off the Mark",
    rule: "Most games as first player.",
    holders: topHolders(
      scopedPlayers(input).map((player) => {
        const known = playerGames(scope, points, games, player).filter(({ game }) => game.firstPlayer !== null);
        const first = known.filter(({ seat }) => seat.isFirst);
        const inferred = first.filter(
          ({ game }) =>
            firstPlayerConfidence(game.firstPlayer, game.firstPlayerSource).confidence !== "High",
        ).length;
        return {
          player,
          value: first.length,
          label: `${first.length} ${first.length === 1 ? "game" : "games"}`,
          n: known.length,
          adminNote: `${inferred} of these inferred.`,
        };
      }),
    ),
  };
}

export function biggestWin(input: AwardInput): AwardResult {
  const { scope, points, games } = input;
  return {
    id: "biggest-win",
    title: "Crushing Victory",
    rule: "Largest winning margin in a single game with both scores recorded.",
    holders: topHolders(
      scopedPlayers(input).map((player) => {
        const scored = playerGames(scope, points, games, player).filter(
          (e) => e.seat.score !== null && e.opponent.score !== null,
        );
        const wins = scored.filter((e) => e.result === "win");
        const top = wins.reduce<(typeof wins)[number] | null>(
          (best, e) =>
            !best || e.seat.score! - e.opponent.score! > best.seat.score! - best.opponent.score!
              ? e
              : best,
          null,
        );
        const value = top ? top.seat.score! - top.opponent.score! : 0;
        return {
          player,
          value,
          label: `${value} VP margin`,
          n: scored.length,
          note: top ? `${top.seat.score}-${top.opponent.score} against ${top.opponent.player}.` : undefined,
          gameId: top?.game.id,
        };
      }),
    ),
  };
}

export function longestWinStreak({ scope, points, games }: AwardInput): AwardResult {
  const ordered = statsGames(scope, points, games).sort(byDateAscending);
  return {
    id: "win-streak",
    title: "On a Roll",
    rule: "Longest run of consecutive wins, in date order. A tie ends the run. Needs at least two wins in a row.",
    holders: topHolders(
      playersIn(scope, ordered).flatMap((player) => {
        const streak = playerStreaks(scope, points, ordered, player);
        return streak.longestWin < 2
          ? []
          : [{ player, value: streak.longestWin, label: `${streak.longestWin} wins`, n: streak.n }];
      }),
    ),
  };
}

export function mostFactions(input: AwardInput): AwardResult {
  const { scope, points, games } = input;
  return {
    id: "faction-collector",
    title: "Faction Collector",
    rule: "Most different factions played. Games with no recorded faction are not counted.",
    holders: topHolders(
      scopedPlayers(input).map((player) => {
        const entries = playerGames(scope, points, games, player);
        const value = new Set(entries.flatMap((e) => (e.seat.faction ? [e.seat.faction] : []))).size;
        return { player, value, label: `${value} ${value === 1 ? "faction" : "factions"}`, n: entries.length };
      }),
    ),
  };
}

export const AWARDS = [
  mostObjectivePoints,
  tacticMaster,
  biggestComeback,
  mostGamesFirst,
  biggestWin,
  longestWinStreak,
  mostFactions,
];

/** Spearhead records no rounds or tactics, so those awards don't apply. */
const SPEARHEAD_AWARDS = [mostGamesFirst, biggestWin, longestWinStreak, mostFactions];

export const computeAwards = (input: AwardInput): AwardResult[] =>
  (input.scope === "aos" ? AWARDS : SPEARHEAD_AWARDS).map((award) => award(input));
