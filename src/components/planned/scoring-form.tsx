"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { completePlannedAction, liveProgressAction, saveProgressAction } from "@/app/[game]/upcoming/actions";
import { ScoreEntry, numberOrNull } from "@/components/scoring/score-entry";
import type { GameInput } from "@/lib/admin/game-input";
import { mergeProgress, type PlannedProgress } from "@/lib/planned/progress";
import type { ReferenceOptions } from "@/lib/reference/resolve";
import { ErrorText, LeagueCodeForm, field, primary, secondary } from "./controls";
import { reach } from "@/lib/planned/reach";

const progressOf = (game: GameInput): PlannedProgress => ({
  scoring: game.scoring,
  firstPlayerId: game.firstPlayerId,
  seats: game.seats.map(({ rounds, tacticsScored }) => ({ rounds, tacticsScored })) as PlannedProgress["seats"],
});

const withProgress = (game: GameInput, progress: PlannedProgress): GameInput => ({
  ...game,
  scoring: progress.scoring,
  firstPlayerId: progress.firstPlayerId,
  seats: game.seats.map((seat, index) => ({ ...seat, ...progress.seats[index] })) as GameInput["seats"],
});

const toSent = (progress: PlannedProgress) => ({
  ...progress,
  seats: progress.seats.map((seat) => ({ ...seat, manualScore: null })),
});

/** Scores for a confirmed planned game, in the same format as the admin wizard. */
export function ScoringForm({
  plannedId,
  initial,
  players,
  reference,
}: {
  plannedId: number;
  initial: GameInput;
  players: { id: number; name: string }[];
  reference: Pick<ReferenceOptions, "cards">;
}) {
  const router = useRouter();
  const [game, setGame] = useState(initial);
  // The saved scores this page last loaded. Only changes from here are saved.
  const [base, setBase] = useState(() => progressOf(initial));
  const [errors, setErrors] = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const playerName = (id: number | null) => players.find((p) => p.id === id)?.name ?? "Player";

  /** Takes in what is saved now, keeping anything entered here since `from`. */
  const catchUp = (saved: PlannedProgress, from: PlannedProgress) => {
    setBase(saved);
    setGame((current) => {
      const merged = mergeProgress(saved, from, progressOf(current));
      return merged ? withProgress(current, merged) : current;
    });
  };

  const saveProgress = () =>
    start(async () => {
      const sent = progressOf(game);
      const result = await reach(() => saveProgressAction(plannedId, toSent(sent), toSent(base)));
      if (!result.ok) {
        setErrors(result.error);
        setNeedsCode(!!result.needsCode);
        setSaved(false);
        return;
      }
      catchUp(result.progress, sent);
      setErrors(null);
      setSaved(true);
    });

  const save = () =>
    start(async () => {
      const result = await reach(() => completePlannedAction(plannedId, {
        firstPlayerId: game.firstPlayerId,
        scoring: game.scoring,
        seats: game.seats.map((seat) => ({
          rounds: seat.rounds,
          tacticsScored: seat.tacticsScored,
          manualScore: seat.manualScore,
        })),
      }, toSent(base)));
      if (!result.ok) {
        if ("conflict" in result && result.conflict) {
          const latest = await reach(() => liveProgressAction(plannedId));
          if (!latest.ok) {
            setErrors(latest.error);
            return;
          }
          const { scoring, firstPlayerId, seats } = latest.progress;
          catchUp({ scoring, firstPlayerId, seats: seats.map(({ rounds, tacticsScored }) => ({ rounds, tacticsScored })) as PlannedProgress["seats"] }, base);
        }
        setErrors(result.error);
        setNeedsCode(!!result.needsCode);
        return;
      }
      router.push(`/aos/games/${result.gameId}`);
      router.refresh();
    });

  return (
    <div className="space-y-4" data-testid="planned-scoring">
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Who took the first turn?</span>
        <select
          value={game.firstPlayerId ?? ""}
          onChange={(event) => setGame((current) => ({ ...current, firstPlayerId: numberOrNull(event.target.value) }))}
          className={field}
        >
          <option value="">Not recorded</option>
          {players.map((player) => (
            <option key={player.id} value={player.id}>{player.name}</option>
          ))}
        </select>
      </label>
      <ScoreEntry
        game={game}
        setGame={(update) => {
          setSaved(false);
          setGame(update);
        }}
        playerName={playerName}
        reference={reference}
      />
      {needsCode && <LeagueCodeForm />}
      {errors && !needsCode && <ErrorText>{errors}</ErrorText>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={pending} onClick={save}>
          {pending ? "Saving…" : "Save scores and add the game"}
        </button>
        {game.scoring !== "manual" && (
          <button type="button" className={secondary} disabled={pending} onClick={saveProgress} data-testid="save-progress">
            Save progress
          </button>
        )}
      </div>
      {saved && (
        <p role="status" className="text-sm text-win">
          Progress saved. In-game mode shows it too.
        </p>
      )}
      <p className="text-xs text-muted">
        Save progress keeps the rounds scored so far without adding the game. Adding the game makes it count in the
        stats, like any other.
      </p>
    </div>
  );
}
