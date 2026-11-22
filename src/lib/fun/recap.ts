import { formatDate } from "../format";
import { gameTitle, winnerLabel, type GameView, type RoundRow } from "../games";
import { buildRoundSeries, niceMax, type RoundSeries } from "../round-chart";

export const RECAP_WIDTH = 1200;
export const RECAP_HEIGHT = 630;

export interface GameRecap {
  title: string;
  date: string;
  /** Never states a Medium, Low or missing plan as fact. */
  plan: string;
  outcome: string;
  seats: { player: string; faction: string; score: string; isWinner: boolean }[];
  /** Both players' running scores, when all five rounds are recorded. */
  series: RoundSeries[] | null;
  chartMax: number;
}

export function recapPlanLabel(
  game: Pick<GameView, "mode" | "battleplan" | "battleplanMatchConfidence">,
): string {
  if (game.mode === "spearhead") return "Spearhead";
  if (!game.battleplan) return "Battleplan unknown";
  const confidence = game.battleplanMatchConfidence ?? "None";
  return confidence === "High"
    ? game.battleplan
    : `Possibly ${game.battleplan} (${confidence} confidence)`;
}

export function buildRecap(game: GameView, rows: RoundRow[]): GameRecap {
  const winner = winnerLabel(game);
  const all = buildRoundSeries(game.seats.map((seat) => seat.player), rows);
  const series = all.length === 2 && all.every((s) => s.points.length === 5) ? all : null;
  const top = series ? Math.max(...series.map((s) => s.points[4].running)) : 0;
  return {
    title: gameTitle(game),
    date: formatDate(game.playedOn),
    plan: recapPlanLabel(game),
    outcome: winner === "Tie" ? "Tie" : `${winner} won`,
    seats: game.seats.map((seat) => ({
      player: seat.player,
      faction: seat.faction ?? "Faction not recorded",
      score: seat.score === null ? "–" : String(seat.score),
      isWinner: seat.isWinner,
    })),
    series,
    chartMax: niceMax(top, 20),
  };
}

/** Pixel positions for a running-score line, round 1 to round 5. */
export function chartPoints(
  series: RoundSeries,
  max: number,
  box: { left: number; right: number; top: number; bottom: number },
): { x: number; y: number }[] {
  const step = (box.right - box.left) / 4;
  return series.points.map((point, index) => ({
    x: box.left + index * step,
    y: box.bottom - (point.running / max) * (box.bottom - box.top),
  }));
}
