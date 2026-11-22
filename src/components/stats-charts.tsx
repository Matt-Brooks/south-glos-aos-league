import { SampleSize } from "@/components/sample-size";
import { formatAverage, formatDate } from "@/lib/format";
import { niceMax, scaleY } from "@/lib/round-chart";
import type { EloHistory } from "@/lib/stats/elo";
import type { RoundAverage } from "@/lib/stats/rounds";

const WIDTH = 340;
const TOOLTIP_BAND = 24;

function HoverReadout({
  text,
  left,
  right,
}: {
  text: string;
  left: number;
  right: number;
}) {
  return (
    <g className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus:opacity-100">
      <rect x={left} y="0" width={right - left} height="19" rx="4" fill="var(--color-foreground)" />
      <text x={(left + right) / 2} y="13.5" textAnchor="middle" fontSize="11" fill="var(--color-surface)">
        {text}
      </text>
    </g>
  );
}

function ratingDomain(history: EloHistory) {
  const values = history.steps.flatMap((step) => Object.values(step.ratings));
  const low = Math.floor(Math.min(...values) / 50) * 50;
  const high = Math.ceil(Math.max(...values) / 50) * 50;
  const min = low === high ? low - 50 : low;
  const max = low === high ? high + 50 : high;
  const step = max - min > 200 ? 100 : 50;
  const ticks: number[] = [];
  for (let tick = Math.ceil(min / step) * step; tick <= max; tick += step) {
    ticks.push(tick);
  }
  return { min, max, ticks };
}

function EloPanel({
  history,
  player,
  domain,
  colour,
}: {
  history: EloHistory;
  player: string;
  colour: string;
  domain: ReturnType<typeof ratingDomain>;
}) {
  const height = 180;
  const left = 36;
  const right = WIDTH - 44;
  const bottom = height - 22;
  const { steps } = history;
  const x = (i: number) => left + (i / Math.max(1, steps.length - 1)) * (right - left);
  const y = (value: number) =>
    scaleY(value - domain.min, domain.max - domain.min, TOOLTIP_BAND, bottom);
  const line = (name: string) =>
    steps.map((step, i) => `${x(i)},${y(step.ratings[name])}`).join(" ");
  const others = Object.keys(steps[0].ratings).filter((name) => name !== player);
  const final = steps.at(-1)!.ratings[player];
  const band = (right - left) / Math.max(1, steps.length - 1);
  const lastDate = steps.at(-1)?.playedOn;
  const firstDate = steps[1]?.playedOn;

  return (
    <figure className="plate min-w-0 p-3" data-testid={`elo-${player}`}>
      <figcaption className="mb-1 text-sm font-semibold">{player}</figcaption>
      <svg
        viewBox={`0 0 ${WIDTH} ${height}`}
        className="block h-auto w-full"
        role="img"
        aria-label={`${player}'s rating over ${steps.length - 1} games, ending at ${Math.round(final)}`}
      >
        <g fontSize="11" fill="var(--chart-muted)">
          {domain.ticks.map((tick) => (
            <g key={tick}>
              <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke="var(--chart-grid)" strokeWidth="1" />
              <text x={left - 5} y={y(tick) + 4} textAnchor="end" className="tabular-nums">{tick}</text>
            </g>
          ))}
          {firstDate && <text x={left} y={height - 6}>{formatDate(firstDate)}</text>}
          {lastDate && <text x={right} y={height - 6} textAnchor="end">{formatDate(lastDate)}</text>}
        </g>
        {others.map((name) => (
          <polyline key={name} points={line(name)} fill="none" stroke="var(--chart-axis)" strokeWidth="1" strokeLinejoin="round" />
        ))}
        <polyline points={line(player)} fill="none" stroke={colour} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="chart-draw" />
        <circle cx={x(steps.length - 1)} cy={y(final)} r="4" fill={colour} stroke="var(--color-surface)" strokeWidth="2" />
        <text x={right + 8} y={y(final) + 4} fontSize="12" fontWeight="600" fill="var(--color-foreground)">
          {Math.round(final)}
        </text>
        {steps.slice(1).map((step, i) => (
          <g key={step.index} className="group">
            <rect x={x(i + 1) - band / 2} y={TOOLTIP_BAND} width={band} height={bottom - TOOLTIP_BAND} fill="transparent" />
            <line
              x1={x(i + 1)}
              x2={x(i + 1)}
              y1={TOOLTIP_BAND}
              y2={bottom}
              stroke="var(--chart-axis)"
              className="pointer-events-none opacity-0 group-hover:opacity-100"
            />
            <HoverReadout
              text={`${step.playedOn ? formatDate(step.playedOn) : step.label}: ${Math.round(step.ratings[player])}`}
              left={left}
              right={right}
            />
          </g>
        ))}
      </svg>
    </figure>
  );
}

/** One panel per player on a shared scale, with the others as grey context. */
export function EloCharts({
  history,
  colours,
}: {
  history: EloHistory;
  colours: Record<string, string>;
}) {
  if (history.steps.length < 2) {
    return <p className="text-sm text-muted">No games to rate.</p>;
  }
  const domain = ratingDomain(history);
  const players = history.final.map((row) => row.player);

  return (
    <div className="space-y-3">
      <div className={`grid gap-3 md:grid-cols-2 ${players.length % 3 === 0 ? "xl:grid-cols-3" : "xl:grid-cols-4"}`}>
        {players.map((player) => (
          <EloPanel key={player} history={history} player={player} domain={domain} colour={colours[player] ?? "var(--chart-line)"} />
        ))}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-ember-soft">Show ratings as a table</summary>
        <div className="mt-2 max-h-80 overflow-auto" tabIndex={0} role="region" aria-label="Ratings table">
          <table className="w-full text-right tabular-nums">
            <thead className="sticky top-0 bg-surface text-xs text-muted">
              <tr>
                <th scope="col" className="py-1 pr-2 text-left font-medium">Game</th>
                {players.map((player) => (
                  <th key={player} scope="col" className="py-1 pl-2 font-medium">{player}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {history.steps.slice(1).map((step) => (
                <tr key={step.index} className="border-t border-line">
                  <td className="py-1 pr-2 text-left whitespace-nowrap">
                    {step.playedOn ? formatDate(step.playedOn) : step.label}
                  </td>
                  {players.map((player) => (
                    <td key={player} className="py-1 pl-2">{Math.round(step.ratings[player])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

/** Average victory points in each battle round, as a single line. */
export function RoundAverageChart({
  perRound,
  player,
}: {
  perRound: RoundAverage[];
  player: string;
}) {
  const points = perRound.filter((point) => point.average !== null);
  if (points.length === 0) return null;

  const height = 190;
  const left = 26;
  const right = WIDTH - 40;
  const bottom = height - 22;
  const max = niceMax(Math.max(...points.map((point) => point.average!)), 5);
  const x = (round: number) => left + 8 + ((round - 1) / 4) * (right - left - 16);
  const y = (value: number) => scaleY(value, max, TOOLTIP_BAND, bottom);
  const stepX = (right - left - 16) / 4;
  const last = points.at(-1)!;
  const ticks: number[] = [];
  for (let tick = 0; tick <= max; tick += 5) ticks.push(tick);

  return (
    <div className="space-y-2" data-testid="round-average-chart">
      <div className="plate p-3 md:max-w-md">
        <svg
          viewBox={`0 0 ${WIDTH} ${height}`}
          className="block h-auto w-full"
          role="group"
          aria-label={`${player}'s average points per round`}
        >
          <g fontSize="11" fill="var(--chart-muted)">
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? "var(--chart-axis)" : "var(--chart-grid)"} strokeWidth="1" />
                <text x={left - 5} y={y(tick) + 4} textAnchor="end" className="tabular-nums">{tick}</text>
              </g>
            ))}
          </g>
          <polyline
            points={points.map((point) => `${x(point.round)},${y(point.average!)}`).join(" ")}
            fill="none"
            stroke="var(--chart-line)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={1}
            className="chart-draw"
          />
          {points.map((point) => (
            <circle key={point.round} cx={x(point.round)} cy={y(point.average!)} r="4" fill="var(--chart-line)" stroke="var(--color-surface)" strokeWidth="2" />
          ))}
          <text x={x(last.round) + 9} y={y(last.average!) + 4} fontSize="12" fontWeight="600" fill="var(--color-foreground)">
            {formatAverage(last.average)}
          </text>
          {points.map((point) => {
            const text = `Round ${point.round}: ${formatAverage(point.average)} VP (n=${point.n})`;
            return (
              <g key={point.round} tabIndex={0} role="img" aria-label={text} className="group outline-none">
                <rect x={x(point.round) - stepX / 2} y={TOOLTIP_BAND} width={stepX} height={bottom - TOOLTIP_BAND + 20} fill="transparent" />
                <text x={x(point.round)} y={height - 6} textAnchor="middle" fontSize="11" fill="var(--chart-muted)">
                  R{point.round}
                </text>
                <HoverReadout text={text} left={left} right={WIDTH - 6} />
              </g>
            );
          })}
        </svg>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-ember-soft">Show as a table</summary>
        <table className="mt-2 w-full max-w-xs text-right tabular-nums">
          <thead className="text-xs text-muted">
            <tr>
              <th scope="col" className="py-1 text-left font-medium">Round</th>
              <th scope="col" className="py-1 font-medium">Average VP</th>
              <th scope="col" className="py-1 font-medium">Sample</th>
            </tr>
          </thead>
          <tbody>
            {perRound.map((point) => (
              <tr key={point.round} className="border-t border-line">
                <td className="py-1 text-left">{point.round}</td>
                <td className="py-1">{formatAverage(point.average)}</td>
                <td className="py-1"><SampleSize n={point.n} compact /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
