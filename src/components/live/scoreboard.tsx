"use client";

import { battleRound, describeRound, seatScore, type TrackerDef } from "@/lib/planned/progress";
import type { PlannedProgressView } from "@/lib/planned/view";
import type { ScoreSeat } from "./round-sheet";
import { Tracker } from "./tracker";

function Trackers({
  seat,
  index,
  defs,
  values,
  canChange,
  onChange,
}: {
  seat: ScoreSeat;
  index: number;
  defs: TrackerDef[];
  values: Record<string, number>;
  canChange: boolean;
  onChange: (seatIndex: number, key: string, value: number) => void;
}) {
  return (
    <div className="space-y-4" data-testid={`trackers-${index + 1}`}>
      {defs.map((def) => (
        <Tracker
          key={def.key}
          def={def}
          player={seat.name}
          value={values[def.key] ?? def.min}
          disabled={!canChange}
          onChange={(value) => onChange(index, def.key, value)}
        />
      ))}
    </div>
  );
}

function ScoreCard({ seat, score, onOpen, index }: { seat: ScoreSeat; score: number; onOpen: () => void; index: number }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`${seat.name}, ${score} points. Enter scores`}
      data-testid={`score-card-${index + 1}`}
      className="plate plate-hover flex min-h-44 w-full flex-col items-center justify-center gap-2 border-t-4 p-card"
      style={{ borderTopColor: seat.colour }}
    >
      <span className="font-display text-title leading-none font-bold uppercase">{seat.name}</span>
      <span className="font-display text-[clamp(4rem,14vw,7rem)] leading-none font-bold tabular-nums">{score}</span>
    </button>
  );
}

/**
 * The battle round, both scores and each player's counters, laid out like the
 * table: one player's counters, both scores, then the other player's counters.
 */
export function Scoreboard({
  progress,
  status,
  seats,
  defs,
  canChange,
  onTracker,
  onOpenScores,
  onFinish,
  onSeeLists,
  error,
}: {
  progress: PlannedProgressView;
  status: string;
  seats: ScoreSeat[];
  defs: TrackerDef[];
  canChange: boolean;
  onTracker: (seatIndex: number, key: string, value: number) => void;
  onOpenScores: () => void;
  onFinish: () => void;
  onSeeLists: () => void;
  error: string | null;
}) {
  const round = battleRound(progress);
  const scores = progress.seats.map((seat) => seatScore(seat, progress.scoring));
  const trackers = (index: number) => (
    <Trackers
      seat={seats[index]}
      index={index}
      defs={defs}
      values={progress.seats[index].trackers}
      canChange={canChange}
      onChange={onTracker}
    />
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6" data-testid="scoreboard">
      <div className="text-center">
        <button
          type="button"
          onClick={onOpenScores}
          aria-haspopup="dialog"
          data-testid="battle-round"
          className="min-h-14 rounded-control px-4 font-display text-title font-bold uppercase underline-offset-4 hover:underline"
        >
          {progress.scoring === "manual" ? "Final score only" : describeRound(round)}
        </button>
        {round.complete && status === "confirmed" && canChange && (
          <div className="mt-3">
            <button
              type="button"
              onClick={onFinish}
              data-testid="finish-button"
              className="min-h-14 rounded-control bg-ember px-6 text-lg font-semibold text-on-ember shadow-ember"
            >
              Finish the game
            </button>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="text-center text-lg text-loss">
          {error}
        </p>
      )}

      {/*
        Each piece renders once and CSS orders it: on a phone each score sits above
        its counters, on a small tablet both scores sit above both sets of counters,
        and on a wide screen the counters flank both scores, as at the table.
      */}
      <div className="grid items-center gap-6 sm:grid-cols-2 lg:grid-cols-[1fr_1.4fr_1.4fr_1fr] md:landscape:grid-cols-[1fr_1.4fr_1.4fr_1fr]">
        <div className="order-1 lg:order-2 md:landscape:order-2">
          <ScoreCard seat={seats[0]} score={scores[0]} onOpen={onOpenScores} index={0} />
        </div>
        <div className="order-2 sm:order-3 lg:order-1 md:landscape:order-1">{trackers(0)}</div>
        <div className="order-3 sm:order-2 lg:order-3 md:landscape:order-3">
          <ScoreCard seat={seats[1]} score={scores[1]} onOpen={onOpenScores} index={1} />
        </div>
        <div className="order-4">{trackers(1)}</div>
      </div>

      <div className="text-center">
        <button
          type="button"
          onClick={onSeeLists}
          className="min-h-14 rounded-control border border-line-strong bg-raised px-6 text-lg font-semibold"
        >
          See lists
        </button>
      </div>
    </div>
  );
}
