"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { completePlannedAction, saveProgressAction } from "@/app/[game]/upcoming/actions";
import { ScoreEntry, numberOrNull } from "@/components/scoring/score-entry";
import type { GameInput } from "@/lib/admin/game-input";
import type { ReferenceOptions } from "@/lib/reference/resolve";
import { ErrorText, LeagueCodeForm, field, primary, secondary } from "./controls";
import { reach } from "@/lib/planned/reach";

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
  const [errors, setErrors] = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const playerName = (id: number | null) => players.find((p) => p.id === id)?.name ?? "Player";

  const saveProgress = () =>
    start(async () => {
      const result = await reach(() => saveProgressAction(plannedId, {
        firstPlayerId: game.firstPlayerId,
        scoring: game.scoring,
        seats: game.seats.map((seat) => ({ rounds: seat.rounds, tacticsScored: seat.tacticsScored, manualScore: null })),
      }));
      if (!result.ok) {
        setErrors(result.error);
        setNeedsCode(!!result.needsCode);
        setSaved(false);
        return;
      }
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
      }));
      if (!result.ok) {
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
