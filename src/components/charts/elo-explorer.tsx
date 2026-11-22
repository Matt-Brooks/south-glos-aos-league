"use client";

import { Brush } from "@visx/brush";
import { scaleLinear } from "@visx/scale";
import { LinePath } from "@visx/shape";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type ComponentProps } from "react";
import { formatDate } from "@/lib/format";
import { gamePath, type LeagueGame } from "@/lib/game-scope";
import type { EloRow, EloStep } from "@/lib/stats/elo";
import { useChartWidth } from "./use-chart-width";

const HEIGHT = 300;
const BRUSH_HEIGHT = 44;
const MARGIN = { top: 12, right: 12, bottom: 12, left: 42 };
const TIP_WIDTH = 190;

type Bounds = Parameters<NonNullable<ComponentProps<typeof Brush>["onChange"]>>[0];

export interface EloExplorerProps {
  game: LeagueGame;
  steps: EloStep[];
  final: EloRow[];
  colours: Record<string, string>;
  /** A one-line result for each game id, shown in the tooltip. */
  summaries: Record<number, string>;
}

export function EloExplorer({ game, steps, final, colours, summaries }: EloExplorerProps) {
  const router = useRouter();
  const clipId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const { ref, width } = useChartWidth();
  const last = steps.length - 1;
  const [mounted, setMounted] = useState(false);
  const [range, setRange] = useState<[number, number]>([0, last]);
  const [brushKey, setBrushKey] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    setRange([0, last]);
    setHover(null);
    setBrushKey((key) => key + 1);
  }, [last]);

  const players = final.map((row) => row.player);
  const values = steps.flatMap((step) => players.map((player) => step.ratings[player]));
  const low = Math.floor(Math.min(...values) / 25) * 25;
  const high = Math.ceil(Math.max(...values) / 25) * 25;
  const right = width - MARGIN.right;
  const bottom = HEIGHT - MARGIN.bottom;
  const x = scaleLinear({ domain: range, range: [MARGIN.left, right] });
  const y = scaleLinear({ domain: [low, high], range: [bottom, MARGIN.top] });
  const brushX = scaleLinear({ domain: [0, last], range: [0, right - MARGIN.left] });
  const brushY = scaleLinear({ domain: [low, high], range: [BRUSH_HEIGHT, 0] });
  const ticks = y.ticks(5);
  const shown = range[1] - range[0];
  const step = hover === null ? null : steps[hover];
  const tipLeft = hover === null ? 0 : Math.min(Math.max((x(hover) ?? 0) - TIP_WIDTH / 2, 0), width - TIP_WIDTH);

  const nearest = (clientX: number, element: Element) => {
    const position = clientX - element.getBoundingClientRect().left + MARGIN.left;
    const index = Math.round(x.invert(position));
    return Math.min(Math.max(index, Math.ceil(range[0])), Math.floor(range[1]));
  };
  const openGame = (index: number | null) => {
    const id = index === null ? null : steps[index]?.gameId;
    if (id) router.push(gamePath(game, `/games/${id}`));
  };
  const zoomTo = (next: [number, number]) => {
    setRange(next);
    setHover(null);
    setBrushKey((key) => key + 1);
  };
  const onBrush = (bounds: Bounds) => {
    if (!bounds) {
      setRange([0, last]);
      return;
    }
    const start = Math.max(0, bounds.x0);
    const end = Math.min(last, bounds.x1);
    if (end - start >= 1) setRange([start, end]);
  };

  const presets: [string, number | null][] = [
    ["All", null],
    ["Last 10", 10],
    ["Last 5", 5],
  ];

  return (
    <div className="space-y-3" data-testid="elo-explorer">
      <ul className="flex flex-wrap gap-2" data-testid="elo-final">
        {final.map((row) => (
          <li key={row.player}>
            <button
              type="button"
              aria-pressed={focus === row.player}
              onClick={() => setFocus((current) => (current === row.player ? null : row.player))}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse" && !focus) setHover(null);
              }}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-control border px-2.5 text-sm ${
                focus === row.player ? "border-ember bg-raised-2" : "border-line-strong bg-raised hover:border-muted"
              }`}
            >
              <span aria-hidden="true" className="inline-block size-2.5 rotate-45 rounded-[1px]" style={{ background: colours[row.player] }} />
              <span className="font-medium">{row.player}</span>
              <span className="font-semibold tabular-nums">{Math.round(row.rating)}</span>
              <span className="text-xs text-muted">n={row.n}</span>
            </button>
          </li>
        ))}
      </ul>

      <div ref={ref} className="relative touch-pan-y">
        <svg width={width} height={HEIGHT} className="block max-w-full" role="group" aria-label="Elo rating of every player over time">
          <defs>
            <clipPath id={clipId}>
              <rect x={MARGIN.left} y={0} width={Math.max(0, right - MARGIN.left)} height={HEIGHT} />
            </clipPath>
          </defs>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={MARGIN.left} x2={right} y1={y(tick)} y2={y(tick)} stroke={tick === 1000 ? "var(--chart-axis)" : "var(--chart-grid)"} />
              <text x={MARGIN.left - 6} y={(y(tick) ?? 0) + 4} textAnchor="end" fontSize="11" fill="var(--chart-muted)" className="tabular-nums">{tick}</text>
            </g>
          ))}
          <g clipPath={`url(#${clipId})`}>
            {players.map((player) => {
              const dimmed = focus !== null && focus !== player;
              return (
                <LinePath
                  key={player}
                  data={steps}
                  x={(_step, index) => x(index) ?? 0}
                  y={(item) => y(item.ratings[player]) ?? 0}
                  stroke={dimmed ? "var(--chart-axis)" : colours[player]}
                  strokeWidth={focus === player ? 3.5 : dimmed ? 1 : 2}
                  strokeLinecap="round"
                  data-player={player}
                  className="[transition:d_300ms_var(--ease-forge),stroke_150ms_ease,stroke-width_150ms_ease]"
                />
              );
            })}
            {step && (
              <>
                <line x1={x(hover!)} x2={x(hover!)} y1={MARGIN.top} y2={bottom} stroke="var(--color-brass)" strokeDasharray="3 3" />
                {players.map((player) => (
                  <circle key={player} cx={x(hover!)} cy={y(step.ratings[player])} r={4} fill={colours[player]} stroke="var(--color-surface)" strokeWidth="2" />
                ))}
              </>
            )}
          </g>
          <rect
            x={MARGIN.left}
            y={0}
            width={Math.max(0, right - MARGIN.left)}
            height={HEIGHT}
            fill="transparent"
            tabIndex={0}
            role="slider"
            aria-label="Game. Use the arrow keys to move through games and Enter to open one"
            aria-valuemin={0}
            aria-valuemax={last}
            aria-valuenow={hover ?? last}
            aria-valuetext={
              steps[hover ?? last]
                ? `${steps[hover ?? last].label}: ${players.map((p) => `${p} ${Math.round(steps[hover ?? last].ratings[p])}`).join(", ")}`
                : undefined
            }
            className="cursor-pointer outline-none focus-visible:stroke-ember-soft"
            onPointerMove={(event) => {
              if (event.pointerType === "mouse") setHover(nearest(event.clientX, event.currentTarget));
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === "mouse") setHover(null);
            }}
            onPointerDown={(event) => {
              if (event.pointerType !== "mouse") {
                setHover(nearest(event.clientX, event.currentTarget));
                setPinned(true);
              }
            }}
            onClick={(event) => {
              if (!pinned) openGame(nearest(event.clientX, event.currentTarget));
            }}
            onBlur={() => setPinned(false)}
            onKeyDown={(event) => {
              const current = hover ?? Math.floor(range[1]);
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                const delta = event.key === "ArrowLeft" ? -1 : 1;
                setHover(Math.min(Math.max(current + delta, Math.ceil(range[0])), Math.floor(range[1])));
              } else if (event.key === "Enter") {
                openGame(hover);
              } else if (event.key === "Escape") {
                setHover(null);
              }
            }}
          />
        </svg>
        {step && step.gameId !== null && (
          <div
            data-testid="elo-tooltip"
            className={`absolute top-1 z-10 rounded-control border border-line-strong bg-raised-2 px-2.5 py-2 text-xs shadow-lift ${pinned ? "" : "pointer-events-none"}`}
            style={{ left: tipLeft, width: TIP_WIDTH }}
          >
            <p className="font-semibold">{step.label}{step.playedOn ? `, ${formatDate(step.playedOn)}` : ""}</p>
            <p className="mb-1 text-muted">{summaries[step.gameId]}</p>
            {[...players]
              .sort((a, b) => step.ratings[b] - step.ratings[a])
              .map((player) => (
                <p key={player} className="flex justify-between gap-2 tabular-nums">
                  <span style={{ color: colours[player] }}>{player}</span>
                  <span>{Math.round(step.ratings[player])}</span>
                </p>
              ))}
            {pinned && (
              <Link href={gamePath(game, `/games/${step.gameId}`)} className="mt-1 block font-semibold text-ember-soft underline underline-offset-2">
                Open game
              </Link>
            )}
          </div>
        )}
      </div>

      {last >= 2 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Zoom to recent games">
            <span className="text-xs text-muted">
              Showing {Math.max(1, Math.round(shown))} of {last} games
            </span>
            {presets
              .filter(([, count]) => count === null || count < last)
              .map(([label, count]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => zoomTo(count === null ? [0, last] : [last - count, last])}
                  className="min-h-9 rounded-control border border-line-strong bg-raised px-2.5 text-xs font-medium hover:border-muted"
                >
                  {label}
                </button>
              ))}
          </div>
          {mounted && (
            <div className="hidden sm:block" data-testid="elo-brush" style={{ marginLeft: MARGIN.left }}>
              <svg width={Math.max(0, right - MARGIN.left)} height={BRUSH_HEIGHT} aria-hidden="true" className="block rounded-chip bg-raised">
                {players.map((player) => (
                  <LinePath
                    key={player}
                    data={steps}
                    x={(_step, index) => brushX(index) ?? 0}
                    y={(item) => brushY(item.ratings[player]) ?? 0}
                    stroke={colours[player]}
                    strokeWidth={1}
                    strokeOpacity={0.8}
                  />
                ))}
                <Brush
                  key={`${brushKey}-${width}`}
                  xScale={brushX}
                  yScale={brushY}
                  width={Math.max(0, right - MARGIN.left)}
                  height={BRUSH_HEIGHT}
                  handleSize={8}
                  brushDirection="horizontal"
                  resizeTriggerAreas={["left", "right"]}
                  // With everything selected there is no box, so a drag can draw a new one.
                  initialBrushPosition={
                    shown >= last ? undefined : { start: { x: brushX(range[0]) ?? 0 }, end: { x: brushX(range[1]) ?? 0 } }
                  }
                  onChange={onBrush}
                  useWindowMoveEvents
                  selectedBoxStyle={{ fill: "rgb(244 123 46 / 0.18)", stroke: "var(--color-ember)" }}
                />
              </svg>
              <p className="mt-1 text-xs text-muted">Drag across this strip to zoom into a stretch of games.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
