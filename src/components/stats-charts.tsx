import { SampleSize } from "@/components/sample-size";
import { formatAverage } from "@/lib/format";
import { niceMax, scaleY } from "@/lib/round-chart";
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
