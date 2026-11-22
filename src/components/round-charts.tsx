import {
  buildRoundSeries,
  niceMax,
  roundedTopBar,
  scaleY,
  type RoundPoint,
  type RoundSeries,
} from "@/lib/round-chart";
import { LegendSwatch } from "@/components/ui/chart-frame";
import { factionHex } from "@/lib/design/factions";
import type { RoundRow, SeatView } from "@/lib/games";
import { RunningScore } from "@/components/charts/running-score";

const WIDTH = 340;
const LEFT = 26;
const TOOLTIP_BAND = 24;
const BAR_WIDTH = 24;
const GAP = 2;
const SERIES_COLOURS = ["var(--chart-player-a)", "var(--chart-player-b)"];

/** Faction colours, unless a mirror match would make the two lines identical. */
function seriesColours(players: string[], seats: Pick<SeatView, "player" | "faction">[]) {
  const colours = players.map((player) => factionHex(seats.find((seat) => seat.player === player)?.faction));
  return colours[0] === colours[1] ? SERIES_COLOURS : colours;
}

function ChartGrid({
  max,
  step,
  right,
  top,
  bottom,
}: {
  max: number;
  step: number;
  right: number;
  top: number;
  bottom: number;
}) {
  const ticks: number[] = [];
  for (let value = 0; value <= max; value += step) ticks.push(value);
  return (
    <g fontSize="11" fill="var(--chart-muted)">
      {ticks.map((value) => {
        const y = scaleY(value, max, top, bottom);
        return (
          <g key={value}>
            <line
              x1={LEFT}
              x2={right}
              y1={y}
              y2={y}
              stroke={value === 0 ? "var(--chart-axis)" : "var(--chart-grid)"}
              strokeWidth="1"
            />
            <text x={LEFT - 5} y={y + 4} textAnchor="end" className="tabular-nums">
              {value}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/** Text in the band above the plot, shown on hover, focus or tap. */
function Readout({ text, right }: { text: string; right: number }) {
  return (
    <g className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus:opacity-100">
      <rect x={LEFT} y="0" width={right - LEFT} height="19" rx="4" fill="var(--color-foreground)" />
      <text
        x={(LEFT + right) / 2}
        y="13.5"
        textAnchor="middle"
        fontSize="11"
        fill="var(--color-surface)"
      >
        {text}
      </text>
    </g>
  );
}

function barText(player: string, point: RoundPoint) {
  return point.objectives === null || point.tactics === null
    ? `${player} R${point.round}: ${point.total} VP (no split)`
    : `${player} R${point.round}: ${point.objectives} obj + ${point.tactics} tac = ${point.total}`;
}

function RoundBars({ series, max }: { series: RoundSeries; max: number }) {
  const height = 190;
  const bottom = height - 22;
  const right = WIDTH - 6;
  const band = (right - LEFT) / 5;
  const y = (value: number) => scaleY(value, max, TOOLTIP_BAND, bottom);

  return (
    <figure className="plate min-w-0 p-3">
      <figcaption className="mb-1 text-sm font-semibold">{series.player}</figcaption>
      <svg
        viewBox={`0 0 ${WIDTH} ${height}`}
        className="block h-auto w-full"
        role="group"
        aria-label={`${series.player}'s victory points per round`}
      >
        <ChartGrid max={max} step={5} right={right} top={TOOLTIP_BAND} bottom={bottom} />
        {series.points.map((point, i) => {
          const x = LEFT + band * i + (band - BAR_WIDTH) / 2;
          const split = point.objectives !== null && point.tactics !== null;
          const objectives = point.objectives ?? 0;
          const tactics = point.tactics ?? 0;
          const objectiveTop = y(objectives);
          const hasBoth = split && objectives > 0 && tactics > 0;
          return (
            <g
              key={point.round}
              tabIndex={0}
              role="img"
              aria-label={barText(series.player, point)}
              className="group outline-none"
            >
              <rect
                x={LEFT + band * i}
                y={TOOLTIP_BAND}
                width={band}
                height={bottom - TOOLTIP_BAND + 20}
                fill="transparent"
              />
              {!split && point.total > 0 && (
                <path
                  d={roundedTopBar(x, y(point.total), BAR_WIDTH, bottom - y(point.total))}
                  fill="var(--chart-unsplit)"
                  className="chart-grow"
                />
              )}
              {split && objectives > 0 && (
                hasBoth ? (
                  <rect
                    x={x}
                    y={objectiveTop}
                    width={BAR_WIDTH}
                    height={bottom - objectiveTop}
                    fill="var(--chart-objectives)"
                  />
                ) : (
                  <path
                    d={roundedTopBar(x, objectiveTop, BAR_WIDTH, bottom - objectiveTop)}
                    fill="var(--chart-objectives)"
                  />
                )
              )}
              {split && tactics > 0 && (
                <path
                  d={roundedTopBar(
                    x,
                    y(point.total),
                    BAR_WIDTH,
                    Math.max(1, objectiveTop - y(point.total) - (hasBoth ? GAP : 0)),
                  )}
                  fill="var(--chart-tactics)"
                />
              )}
              <text
                x={LEFT + band * (i + 0.5)}
                y={height - 6}
                textAnchor="middle"
                fontSize="11"
                fill="var(--chart-muted)"
              >
                R{point.round}
              </text>
              <Readout text={barText(series.player, point)} right={right} />
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export function RoundCharts({
  players,
  rows,
  seats,
}: {
  players: string[];
  rows: RoundRow[];
  seats: Pick<SeatView, "player" | "faction">[];
}) {
  const series = buildRoundSeries(players, rows);
  const roundMax = niceMax(Math.max(...rows.map((row) => row.total)), 5);
  const hasSplit = rows.some((row) => row.objectives !== null);
  const hasUnsplit = rows.some((row) => row.objectives === null);

  return (
    <div className="space-y-5" data-testid="round-charts">
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Victory points per round</h3>
        <p className="flex flex-wrap gap-3 text-xs" data-testid="round-legend">
          {hasSplit && <LegendSwatch colour="var(--chart-objectives)" label="Objectives" />}
          {hasSplit && <LegendSwatch colour="var(--chart-tactics)" label="Battle tactics" />}
          {hasUnsplit && <LegendSwatch colour="var(--chart-unsplit)" label="Round total (no split recorded)" />}
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {series.map((s) => (
            <RoundBars key={s.player} series={s} max={roundMax} />
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Running score</h3>
        <div className="plate p-3"><RunningScore series={series} colours={seriesColours(series.map((s) => s.player), seats)} /></div>
      </div>
    </div>
  );
}
