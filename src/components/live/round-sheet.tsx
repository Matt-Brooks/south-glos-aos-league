"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { completePlannedAction, saveProgressAction } from "@/app/[game]/upcoming/actions";
import { ROUND_NUMBERS, TACTIC_VP, type RoundInput } from "@/lib/admin/game-input";
import { roundScored, seatScore, type PlannedProgress, type SeatProgress } from "@/lib/planned/progress";
import type { PlannedProgressView } from "@/lib/planned/view";
import { TACTIC_LEVELS, tacticRuleProblems } from "@/lib/tactics/levels";
import { Sheet } from "./sheet";
import { reach } from "@/lib/planned/reach";

export interface ScoreSeat {
  name: string;
  playerId: number | null;
  colour: string;
  /** The list's two tactic cards, by name. */
  cards: string[];
}

const bigButton = "flex size-16 shrink-0 items-center justify-center rounded-full border border-line-strong bg-raised text-4xl leading-none font-semibold";
const primary = "min-h-14 w-full rounded-control bg-ember px-4 text-lg font-semibold text-on-ember disabled:opacity-50";

const toSaved = (progress: PlannedProgressView, seats: SeatProgress[] = progress.seats) => ({
  scoring: progress.scoring,
  firstPlayerId: progress.firstPlayerId,
  seats: seats.map((seat) => ({ rounds: seat.rounds, tacticsScored: seat.tacticsScored, manualScore: null })),
});

/** Why scoring can't happen here yet, if it can't. */
export function scoringBlocked(status: string, progress: PlannedProgressView, gamePath: string) {
  if (status !== "confirmed") {
    return (
      <p className="plate p-card text-lg" data-testid="confirm-first">
        Confirm the battleplan on the{" "}
        <Link href={gamePath} className="underline underline-offset-2">
          game page
        </Link>{" "}
        before entering scores.
      </p>
    );
  }
  if (progress.scoring === "manual") {
    return (
      <p className="plate p-card text-lg">
        This game is being scored as a final score only. Enter it on the{" "}
        <Link href={`${gamePath}/score`} className="underline underline-offset-2">
          score page
        </Link>
        .
      </p>
    );
  }
  return null;
}

function SeatRound({
  seat,
  progress,
  round,
  totals,
  onChange,
}: {
  seat: ScoreSeat;
  progress: SeatProgress;
  round: number;
  totals: boolean;
  onChange: (next: SeatProgress) => void;
}) {
  const cell = progress.rounds[round - 1];
  const scored = roundScored(cell, totals ? "totals" : "split");
  const value = totals ? cell.total : cell.objectives;
  const ticked = (card: string) => progress.tacticsScored.some((t) => t.tactic === card && t.round === round);
  const level = (card: string) => progress.tacticsScored.filter((t) => t.tactic === card && t.round < round).length + 1;

  const setCell = (patch: Partial<RoundInput>, tacticsScored = progress.tacticsScored) => {
    const rounds = [...progress.rounds];
    rounds[round - 1] = { ...cell, ...patch };
    onChange({ rounds, tacticsScored });
  };
  const ticksFor = (list: { tactic: string; round: number }[]) => list.filter((t) => t.round === round).length * TACTIC_VP;
  const start = () => (totals ? setCell({ total: 0 }) : setCell({ objectives: 0, tactics: ticksFor(progress.tacticsScored) }));
  const clear = () =>
    setCell(
      { objectives: null, tactics: null, total: null },
      progress.tacticsScored.filter((t) => t.round !== round),
    );
  const step = (by: number) => {
    const next = Math.max(0, (value ?? 0) + by);
    if (totals) setCell({ total: next });
    else setCell({ objectives: next });
  };
  const toggle = (card: string) => {
    const tacticsScored = ticked(card)
      ? progress.tacticsScored.filter((t) => !(t.tactic === card && t.round === round))
      : [...progress.tacticsScored, { tactic: card, round }];
    setCell({ objectives: cell.objectives ?? 0, tactics: ticksFor(tacticsScored) }, tacticsScored);
  };

  const roundVp = totals ? (cell.total ?? 0) : (cell.objectives ?? 0) + (cell.tactics ?? 0);
  return (
    <section className="plate space-y-4 border-l-4 p-card" style={{ borderLeftColor: seat.colour }} data-testid="round-seat">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-display text-title leading-none font-bold uppercase">{seat.name}</h3>
        <p className="text-lg text-muted tabular-nums">
          {scored ? `${roundVp} this round` : "Not scored"} · {seatScore(progress, totals ? "totals" : "split")} total
        </p>
      </div>

      {!scored ? (
        <button type="button" onClick={start} className="min-h-16 w-full rounded-control border-2 border-dashed border-line-strong text-lg font-semibold">
          Score round {round} for {seat.name}
        </button>
      ) : (
        <div className="space-y-2">
          <p className="text-center text-sm font-semibold tracking-wide text-muted uppercase">{totals ? "Round total" : "Objectives"}</p>
          <div className="flex items-center justify-between gap-3">
            <button type="button" onClick={() => step(-1)} disabled={(value ?? 0) <= 0} aria-label={`${seat.name}: one less`} className={`${bigButton} disabled:opacity-35`}>
              −
            </button>
            <output aria-live="polite" aria-label={`${seat.name} round ${round} ${totals ? "total" : "objectives"}`} className="font-display text-hero leading-none font-bold tabular-nums">
              {value}
            </output>
            <button type="button" onClick={() => step(1)} aria-label={`${seat.name}: one more`} className={bigButton}>
              +
            </button>
          </div>
          <button type="button" onClick={clear} className="mx-auto block min-h-11 px-3 text-base text-muted underline underline-offset-2">
            Clear round {round} for {seat.name}
          </button>
        </div>
      )}

      {!totals && seat.cards.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold tracking-wide text-muted uppercase">Battle tactics scored this round</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {seat.cards.map((card) => {
              const on = ticked(card);
              const at = level(card);
              return (
                <button
                  key={card}
                  type="button"
                  onClick={() => toggle(card)}
                  aria-pressed={on}
                  className={`flex min-h-16 flex-col items-start justify-center rounded-control border-2 px-4 text-left ${
                    on ? "border-brass bg-brass/15" : "border-line bg-surface"
                  }`}
                >
                  <span className="text-lg font-semibold">{card}</span>
                  <span className={`text-sm ${at > TACTIC_LEVELS ? "font-semibold text-loss" : "text-muted"}`}>
                    {on ? `+${TACTIC_VP} · ` : ""}
                    {at > TACTIC_LEVELS ? "No levels left" : `Level ${at}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

/** Touch-friendly round scoring for both players, saved as the game goes. */
export function RoundSheet({
  plannedId,
  gamePath,
  status,
  progress: latest,
  seats,
  startRound,
  onSaved,
  onClose,
}: {
  plannedId: number;
  gamePath: string;
  status: string;
  progress: PlannedProgressView;
  seats: ScoreSeat[];
  startRound: number;
  onSaved: (progress: PlannedProgress) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  // What the sheet opened with. Polls carry on behind it, and only changes from here are saved.
  const [progress] = useState(latest);
  const [round, setRound] = useState(startRound);
  const [draft, setDraft] = useState<SeatProgress[]>(progress.seats.map(({ rounds, tacticsScored }) => ({ rounds, tacticsScored })));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const blocked = scoringBlocked(status, progress, gamePath);
  const totals = progress.scoring === "totals";
  const warnings = totals
    ? []
    : draft.flatMap((seat, index) =>
        tacticRuleProblems({
          rounds: seat.rounds.map((r) => ({ objectives: r.objectives, tactics: r.tactics, total: null })),
          tacticsScored: seat.tacticsScored,
          final: null,
        }).map((problem) => `${seats[index].name}: ${problem}`),
      );

  const save = () =>
    start(async () => {
      const result = await reach(() => saveProgressAction(plannedId, toSaved(progress, draft), toSaved(progress)));
      if (!result.ok) {
        setError(result.error);
        if (result.needsCode) router.refresh();
        return;
      }
      onSaved(result.progress);
      onClose();
    });

  return (
    <Sheet testId="round-sheet" title="Scores" subtitle="Tap a round, then score it for each player." onClose={onClose}>
      {blocked ?? (
        <>
          <div className="grid grid-cols-5 gap-2" role="group" aria-label="Battle round">
            {ROUND_NUMBERS.map((number) => (
              <button
                key={number}
                type="button"
                onClick={() => setRound(number)}
                aria-pressed={round === number}
                aria-label={`Round ${number}`}
                className={`min-h-14 rounded-control border-2 font-display text-heading font-bold ${
                  round === number ? "border-ember bg-raised-2" : "border-line bg-surface text-muted"
                }`}
              >
                {number}
              </button>
            ))}
          </div>
          {seats.map((seat, index) => (
            <SeatRound
              key={seat.name + index}
              seat={seat}
              progress={draft[index]}
              round={round}
              totals={totals}
              onChange={(next) => setDraft((current) => current.map((s, i) => (i === index ? next : s)))}
            />
          ))}
          {warnings.length > 0 && (
            <div role="status" className="rounded-control border border-brass/60 bg-brass/10 p-3 text-base">
              <p className="font-semibold">Check these scores (you can still save)</p>
              <ul className="mt-1 list-disc pl-5">
                {warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          )}
          {error && (
            <p role="alert" className="text-lg text-loss">
              {error}
            </p>
          )}
          <button type="button" onClick={save} disabled={pending} className={primary} data-testid="save-round">
            {pending ? "Saving…" : "Save scores"}
          </button>
        </>
      )}
    </Sheet>
  );
}

/** Once every round is scored: who went first, then the game is added. */
export function FinishSheet({
  plannedId,
  progress,
  seats,
  onConflict,
  onClose,
}: {
  plannedId: number;
  progress: PlannedProgressView;
  seats: ScoreSeat[];
  /** Another device changed the scores, so load them. */
  onConflict: () => Promise<void>;
  onClose: () => void;
}) {
  const router = useRouter();
  const [first, setFirst] = useState<number | null>(progress.firstPlayerId);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const finish = () =>
    start(async () => {
      const result = await reach(() => completePlannedAction(plannedId, { ...toSaved(progress), firstPlayerId: first }, toSaved(progress)));
      if (!result.ok) {
        if ("conflict" in result && result.conflict) await onConflict();
        setError(result.error);
        return;
      }
      router.push(`/aos/games/${result.gameId}`);
      router.refresh();
    });

  return (
    <Sheet testId="finish-sheet" title="Finish the game" onClose={onClose}>
      <p className="font-display text-title font-bold uppercase" data-testid="finish-scores">
        {seats.map((seat, index) => `${seat.name} ${seatScore(progress.seats[index], progress.scoring)}`).join(" v ")}
      </p>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-lg font-semibold">Who took the first turn?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {[...seats.map((seat) => ({ id: seat.playerId, label: seat.name })), { id: null, label: "Not recorded" }].map((option) => (
            <button
              key={option.label}
              type="button"
              onClick={() => setFirst(option.id)}
              aria-pressed={first === option.id}
              className={`min-h-14 rounded-control border-2 px-3 text-lg font-semibold ${
                first === option.id ? "border-ember bg-raised-2" : "border-line bg-surface text-muted"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-lg text-loss">
          {error}
        </p>
      )}
      <button type="button" onClick={finish} disabled={pending} className={primary} data-testid="finish-game">
        {pending ? "Adding the game…" : "Add the game"}
      </button>
      <p className="text-base text-muted">The game then counts in the stats, like any other.</p>
    </Sheet>
  );
}
