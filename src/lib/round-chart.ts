import type { RoundRow } from "./games";

export interface RoundPoint {
  round: number;
  objectives: number | null;
  tactics: number | null;
  total: number;
  running: number;
}

export interface RoundSeries {
  player: string;
  points: RoundPoint[];
}

/** Groups rows by player in seat order and adds the running score. */
export function buildRoundSeries(
  players: string[],
  rows: RoundRow[],
): RoundSeries[] {
  return players
    .map((player) => {
      let running = 0;
      const points = rows
        .filter((row) => row.player === player)
        .sort((a, b) => a.round - b.round)
        .map((row) => {
          running += row.total;
          return {
            round: row.round,
            objectives: row.objectives,
            tactics: row.tactics,
            total: row.total,
            running,
          };
        });
      return { player, points };
    })
    .filter((series) => series.points.length > 0);
}

/** Rounds up to the next multiple of step, and is never below step. */
export function niceMax(value: number, step: number): number {
  return Math.max(step, Math.ceil(value / step) * step);
}

/** The vertical pixel position of a value on a chart's single axis. */
export function scaleY(
  value: number,
  max: number,
  top: number,
  bottom: number,
): number {
  return bottom - (value / max) * (bottom - top);
}

/** A bar outline with a rounded data end and a square baseline. */
export function roundedTopBar(
  x: number,
  y: number,
  width: number,
  height: number,
  radius = 4,
): string {
  const r = Math.min(radius, height, width / 2);
  return [
    `M${x},${y + height}`,
    `V${y + r}`,
    `Q${x},${y} ${x + r},${y}`,
    `H${x + width - r}`,
    `Q${x + width},${y} ${x + width},${y + r}`,
    `V${y + height}`,
    "Z",
  ].join(" ");
}
