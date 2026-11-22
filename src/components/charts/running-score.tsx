"use client";

import { curveMonotoneX } from "@visx/curve";
import { scaleLinear } from "@visx/scale";
import { LinePath } from "@visx/shape";
import { useState } from "react";
import { LegendSwatch } from "@/components/ui/chart-frame";
import { niceMax, type RoundSeries } from "@/lib/round-chart";
import { useChartWidth } from "./use-chart-width";

const HEIGHT = 230;
const MARGIN = { top: 12, right: 14, bottom: 26, left: 32 };
const ROUNDS = [0, 1, 2, 3, 4];

/** Running score with a shared highlight between the chart and its table. */
export function RunningScore({ series, colours }: { series: RoundSeries[]; colours: string[] }) {
  const { ref, width } = useChartWidth();
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(...series.map((s) => s.points.at(-1)?.running ?? 0)), 20);
  const x = scaleLinear({ domain: [0, 4], range: [MARGIN.left + 8, width - MARGIN.right - 8] });
  const y = scaleLinear({ domain: [0, max], range: [HEIGHT - MARGIN.bottom, MARGIN.top] });
  const ticks: number[] = [];
  for (let value = 0; value <= max; value += 20) ticks.push(value);
  const band = (x(1) ?? 0) - (x(0) ?? 0);
  const tipLeft = active === null ? 0 : Math.min(Math.max((x(active) ?? 0) - 78, 0), width - 156);

  return (
    <div className="space-y-2" data-testid="running-score">
      <p className="flex flex-wrap gap-3">
        {series.map((s, index) => (
          <LegendSwatch key={s.player} colour={colours[index]} label={s.player} />
        ))}
      </p>
      <div ref={ref} className="relative">
        <svg width={width} height={HEIGHT} role="group" aria-label="Running score after each round" className="block max-w-full">
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? "var(--chart-axis)" : "var(--chart-grid)"} />
              <text x={MARGIN.left - 6} y={(y(tick) ?? 0) + 4} textAnchor="end" fontSize="11" fill="var(--chart-muted)" className="tabular-nums">{tick}</text>
            </g>
          ))}
          {active !== null && (
            <line x1={x(active)} x2={x(active)} y1={MARGIN.top} y2={HEIGHT - MARGIN.bottom} stroke="var(--color-brass)" strokeDasharray="3 3" />
          )}
          {series.map((s, index) => (
            <g key={s.player}>
              <LinePath
                data={s.points}
                x={(_point, i) => x(i) ?? 0}
                y={(point) => y(point.running) ?? 0}
                curve={curveMonotoneX}
                stroke={colours[index]}
                strokeWidth={2.5}
                strokeLinecap="round"
                pathLength={1}
                className="chart-draw"
              />
              {s.points.map((point, i) => (
                <circle key={point.round} cx={x(i)} cy={y(point.running)} r={active === i ? 5.5 : 3.5} fill={colours[index]} stroke="var(--color-surface)" strokeWidth="2" />
              ))}
            </g>
          ))}
          {ROUNDS.map((i) => {
            const text = series.map((s) => `${s.player} ${s.points[i]?.running ?? "–"}`).join(", ");
            return (
              <g
                key={i}
                tabIndex={0}
                role="img"
                aria-label={`After round ${i + 1}: ${text}`}
                className="outline-none"
                onPointerEnter={() => setActive(i)}
                onPointerDown={() => setActive(i)}
                onPointerLeave={(event) => {
                  if (event.pointerType === "mouse") setActive(null);
                }}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              >
                <rect x={(x(i) ?? 0) - band / 2} y={MARGIN.top} width={band} height={HEIGHT - MARGIN.top} fill="transparent" />
                <text x={x(i)} y={HEIGHT - 8} textAnchor="middle" fontSize="11" fill={active === i ? "var(--color-brass)" : "var(--chart-muted)"}>
                  R{i + 1}
                </text>
              </g>
            );
          })}
        </svg>
        {active !== null && (
          <div className="pointer-events-none absolute top-1 z-10 w-39 rounded-control border border-line-strong bg-raised-2 px-2 py-1.5 text-xs shadow-lift" style={{ left: tipLeft }}>
            <p className="font-semibold">After round {active + 1}</p>
            {series.map((s, index) => (
              <p key={s.player} className="flex justify-between gap-2 tabular-nums">
                <span style={{ color: colours[index] }}>{s.player}</span>
                <span>{s.points[active]?.running ?? "–"}</span>
              </p>
            ))}
          </div>
        )}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-ember-soft">Show as a table</summary>
        <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label="Round scores table">
          <table className="w-full text-left tabular-nums">
            <thead className="text-xs text-muted">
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
                s.points.map((p, i) => (
                  <tr
                    key={`${s.player}-${p.round}`}
                    data-active={active === i ? "true" : undefined}
                    onPointerEnter={() => setActive(i)}
                    onPointerLeave={() => setActive(null)}
                    className="border-t border-line data-[active=true]:bg-raised-2"
                  >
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
    </div>
  );
}
