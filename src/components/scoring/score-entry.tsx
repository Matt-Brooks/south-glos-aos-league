"use client";

import type { Dispatch, ReactNode, SetStateAction } from "react";
import {
  ROUND_NUMBERS,
  TACTIC_VP,
  finalScore,
  roundTotal,
  runningTotals,
  type GameInput,
  type RoundInput,
  type ScoringMode,
  type SeatInput,
} from "@/lib/admin/game-input";
import type { ReferenceOptions } from "@/lib/reference/resolve";
import { TACTIC_LEVELS, tacticRuleProblems } from "@/lib/tactics/levels";

export const scoreField = "w-full rounded-control border border-line-strong bg-surface px-2 py-2 text-base ";

export const numberOrNull = (value: string) => {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      {children}
    </label>
  );
}

function VpInput({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <input
      aria-label={label}
      type="number"
      inputMode="numeric"
      min={0}
      value={value ?? ""}
      onChange={(event) => onChange(numberOrNull(event.target.value))}
      className="h-11 w-full min-w-0 rounded-control border border-line-strong bg-surface px-1 text-center text-base"
    />
  );
}

/**
 * Round-by-round scores for both players, with tactics ticked per round. Used
 * by the admin game wizard and by scoring a planned game.
 */
export function ScoreEntry({
  game,
  setGame,
  playerName,
  reference,
}: {
  game: GameInput;
  setGame: Dispatch<SetStateAction<GameInput>>;
  playerName: (id: number | null) => string;
  reference: Pick<ReferenceOptions, "cards">;
}) {
  const isSpearhead = game.mode === "spearhead";
  const updateSeat = (index: number, patch: Partial<SeatInput>) =>
    setGame((current) => {
      const seats = [...current.seats] as [SeatInput, SeatInput];
      seats[index] = { ...seats[index], ...patch };
      return { ...current, seats };
    });
  const updateRound = (index: number, round: number, patch: Partial<RoundInput>) =>
    setGame((current) => {
      const seats = [...current.seats] as [SeatInput, SeatInput];
      const rounds = [...seats[index].rounds];
      rounds[round - 1] = { ...rounds[round - 1], ...patch };
      seats[index] = { ...seats[index], rounds };
      return { ...current, seats };
    });
  const tacticOptions = (index: number) => {
    const seat = game.seats[index];
    const fromCards = seat.tacticCardIds.flatMap((id) => reference.cards.find((card) => card.id === id)?.name ?? []);
    return [...new Set([...fromCards, ...seat.tacticsScored.map((t) => t.tactic)])];
  };
  const toggleTactic = (index: number, tactic: string, round: number) => {
    const seat = game.seats[index];
    const has = seat.tacticsScored.some((t) => t.tactic === tactic && t.round === round);
    const tacticsScored = has
      ? seat.tacticsScored.filter((t) => !(t.tactic === tactic && t.round === round))
      : [...seat.tacticsScored, { tactic, round }];
    const cards = tacticsScored.filter((t) => t.round === round).length;
    updateSeat(index, { tacticsScored });
    updateRound(index, round, { tactics: cards * TACTIC_VP });
  };
  const scores = game.seats.map((seat) => finalScore(seat, game.scoring));
  /** The level this tick scores (or would score): the card's nth round so far. */
  const levelAt = (seat: SeatInput, tactic: string, round: number) =>
    seat.tacticsScored.filter((t) => t.tactic === tactic && t.round < round).length + 1;
  // Age of Sigmar rules, shown as warnings only. Saving is never blocked.
  const warnings = isSpearhead
    ? []
    : game.seats.flatMap((seat, index) =>
        tacticRuleProblems({
          rounds: seat.rounds.map((round) =>
            game.scoring === "split"
              ? { objectives: round.objectives, tactics: round.tactics, total: null }
              : { objectives: null, tactics: null, total: round.total },
          ),
          tacticsScored: game.scoring === "split" ? seat.tacticsScored : [],
          final: scores[index],
        }).map((problem) => `${playerName(seat.playerId)}: ${problem}`),
      );

  return (
    <section className="space-y-4">
      {!isSpearhead && (
        <Field label="How were scores recorded?">
          <select
            value={game.scoring}
            onChange={(e) => setGame((current) => ({ ...current, scoring: e.target.value as ScoringMode }))}
            className={scoreField}
          >
            <option value="split">Objectives and tactics per round</option>
            <option value="totals">Round totals only</option>
            <option value="manual">Final score only (rounds unknown)</option>
          </select>
        </Field>
      )}
      {game.scoring === "manual" ? (
        game.seats.map((seat, index) => (
          <Field key={index} label={`${playerName(seat.playerId)} final score`}>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={seat.manualScore ?? ""}
              onChange={(e) => updateSeat(index, { manualScore: numberOrNull(e.target.value) })}
              className={scoreField}
            />
          </Field>
        ))
      ) : (
        ROUND_NUMBERS.map((round) => (
          <fieldset key={round} className="space-y-2 rounded border border-line p-3">
            <legend className="px-1 text-sm font-semibold">Round {round}</legend>
            {game.seats.map((seat, index) => {
              const name = playerName(seat.playerId);
              const cell = seat.rounds[round - 1];
              const options = tacticOptions(index);
              return (
                <div key={index} className="space-y-1">
                  <p className="flex justify-between text-sm font-medium">
                    <span>{name}</span>
                    <span className="tabular-nums text-muted">
                      Round {roundTotal(cell, game.scoring) ?? "–"} · Total {runningTotals(seat, game.scoring)[round - 1]}
                    </span>
                  </p>
                  {game.scoring === "split" ? (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs">Objectives<VpInput label={`${name} round ${round} objectives`} value={cell.objectives} onChange={(objectives) => updateRound(index, round, { objectives })} /></label>
                      <label className="text-xs">Tactic VP<VpInput label={`${name} round ${round} tactic VP`} value={cell.tactics} onChange={(tactics) => updateRound(index, round, { tactics })} /></label>
                    </div>
                  ) : (
                    <VpInput label={`${name} round ${round} total`} value={cell.total} onChange={(total) => updateRound(index, round, { total })} />
                  )}
                  {game.scoring === "split" && options.map((tactic) => {
                    const level = levelAt(seat, tactic, round);
                    const over = level > TACTIC_LEVELS;
                    return (
                      <label key={tactic} className="flex min-h-11 items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="size-5"
                          checked={seat.tacticsScored.some((t) => t.tactic === tactic && t.round === round)}
                          onChange={() => toggleTactic(index, tactic, round)}
                        />
                        <span className="min-w-0 flex-1">{tactic}</span>
                        {!isSpearhead && (
                          <span
                            data-testid="tactic-level"
                            className={`shrink-0 text-xs tabular-nums ${over ? "font-semibold text-loss" : "text-muted"}`}
                          >
                            {over ? "No levels left" : `Level ${level}`}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              );
            })}
          </fieldset>
        ))
      )}
      {warnings.length > 0 && (
        <div role="status" data-testid="score-warnings" className="rounded-control border border-brass/60 bg-brass/10 p-3 text-sm">
          <p className="font-semibold">Check these scores (you can still save)</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}
      <p data-testid="final-score"
 className="rounded bg-raised px-3 py-2 text-sm font-semibold">
        Final: {game.seats.map((seat, index) => `${playerName(seat.playerId)} ${scores[index] ?? "–"}`).join(" v ")}
      </p>
    </section>
  );
}
