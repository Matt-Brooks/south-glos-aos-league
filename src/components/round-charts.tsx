import {
  buildRoundSeries,
  niceMax,
  roundedTopBar,
  scaleY,
  type RoundPoint,
  type RoundSeries,
} from "@/lib/round-chart";
import type { RoundRow } from "@/lib/games";

const WIDTH = 340;
const LEFT = 26;
const TOOLTIP_BAND = 24;
const BAR_WIDTH = 24;
const GAP = 2;
const SERIES_COLOURS = ["var(--chart-player-a)", "var(--chart-player-b)"];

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
      <rect x={LEFT} y="0" width={right - LEFT} height="19" rx="4" fill="var(--foreground)" />
      <text
        x={(LEFT + right) / 2}
        y="13.5"
        textAnchor="middle"
        fontSize="11"
        fill="var(--background)"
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
    <figure className="min-w-0">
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

function RunningScore({ series }: { series: RoundSeries[] }) {
  const height = 220;
  const bottom = height - 22;
  const right = WIDTH - 72;
  const finals = series.map((s) => s.points.at(-1)?.running ?? 0);
  const max = niceMax(Math.max(...finals), 20);
  const y = (value: number) => scaleY(value, max, TOOLTIP_BAND, bottom);
  const stepX = (right - LEFT - 14) / 4;
  const x = (i: number) => LEFT + 7 + stepX * i;
  // Close end labels would overlap, so the legend and readout carry them.
  const labelsFit =
    finals.length < 2 || Math.abs(y(finals[0]) - y(finals[1])) >= 14;

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${height}`}
      className="block h-auto w-full"
      role="group"
      aria-label="Running score after each round"
    >
      <ChartGrid max={max} step={20} right={right} top={TOOLTIP_BAND} bottom={bottom} />
      {series.map((s, index) => (
        <g key={s.player}>
          <polyline
            points={s.points.map((p, i) => `${x(i)},${y(p.running)}`).join(" ")}
            fill="none"
            stroke={SERIES_COLOURS[index]}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {s.points.map((p, i) => (
            <circle
              key={p.round}
              cx={x(i)}
              cy={y(p.running)}
              r="4"
              fill={SERIES_COLOURS[index]}
              stroke="var(--background)"
              strokeWidth="2"
            />
          ))}
          {labelsFit && (
            <text
              x={x(4) + 9}
              y={y(s.points.at(-1)?.running ?? 0) + 4}
              fontSize="12"
              fontWeight="600"
              fill="var(--foreground)"
            >
              {s.player} {s.points.at(-1)?.running}
            </text>
          )}
        </g>
      ))}
      {[0, 1, 2, 3, 4].map((i) => {
        const text = series
          .map((s) => `${s.player} ${s.points[i]?.running ?? "–"}`)
          .join(" · ");
        return (
          <g
            key={i}
            tabIndex={0}
            role="img"
            aria-label={`After round ${i + 1}: ${text}`}
            className="group outline-none"
          >
            <rect
              x={x(i) - stepX / 2}
              y={TOOLTIP_BAND}
              width={stepX}
              height={bottom - TOOLTIP_BAND + 20}
              fill="transparent"
            />
            <line
              x1={x(i)}
              x2={x(i)}
              y1={TOOLTIP_BAND}
              y2={bottom}
              stroke="var(--chart-axis)"
              strokeWidth="1"
              className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus:opacity-100"
            />
            <text
              x={x(i)}
              y={height - 6}
              textAnchor="middle"
              fontSize="11"
              fill="var(--chart-muted)"
            >
              R{i + 1}
            </text>
            <Readout text={`After R${i + 1}: ${text}`} right={WIDTH - 6} />
          </g>
        );
      })}
    </svg>
  );
}

function Swatch({ colour, label }: { colour: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className="inline-block size-2.5 rounded-sm"
        style={{ background: colour }}
      />
      {label}
    </span>
  );
}

function RoundTable({ series }: { series: RoundSeries[] }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-medium">Show as a table</summary>
      <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label="Round scores table">
        <table className="w-full text-left tabular-nums">
          <thead className="text-xs text-foreground/70">
            <tr>
              <th className="py-1 pr-2 font-medium">Player</th>
              <th className="py-1 pr-2 font-medium">Round</th>
              <th className="py-1 pr-2 text-right font-medium">Objectives</th>
              <th className="py-1 pr-2 text-right font-medium">Tactics</th>
              <th className="py-1 pr-2 text-right font-medium">Total</th>
              <th className="py-1 text-right font-medium">Running</th>
            </tr>
          </thead>
          <tbody>
            {series.flatMap((s) =>
              s.points.map((p) => (
                <tr key={`${s.player}-${p.round}`} className="border-t border-black/10 dark:border-white/15">
                  <td className="py-1 pr-2">{s.player}</td>
                  <td className="py-1 pr-2">{p.round}</td>
                  <td className="py-1 pr-2 text-right">{p.objectives ?? "–"}</td>
                  <td className="py-1 pr-2 text-right">{p.tactics ?? "–"}</td>
                  <td className="py-1 pr-2 text-right">{p.total}</td>
                  <td className="py-1 text-right">{p.running}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function RoundCharts({
  players,
  rows,
}: {
  players: string[];
  rows: RoundRow[];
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
          {hasSplit && <Swatch colour="var(--chart-objectives)" label="Objectives" />}
          {hasSplit && <Swatch colour="var(--chart-tactics)" label="Battle tactics" />}
          {hasUnsplit && <Swatch colour="var(--chart-unsplit)" label="Round total (no split recorded)" />}
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {series.map((s) => (
            <RoundBars key={s.player} series={s} max={roundMax} />
          ))}
        </div>
      </div>

      <div className="space-y-2 md:max-w-[calc(50%-0.5rem)]">
        <h3 className="text-sm font-semibold">Running score</h3>
        <p className="flex flex-wrap gap-3 text-xs">
          {series.map((s, index) => (
            <Swatch key={s.player} colour={SERIES_COLOURS[index]} label={s.player} />
          ))}
        </p>
        <RunningScore series={series} />
      </div>

      <RoundTable series={series} />
    </div>
  );
}
