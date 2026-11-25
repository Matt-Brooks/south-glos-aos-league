"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { completePlannedAction } from "@/app/[game]/upcoming/actions";
import { ScoreEntry, numberOrNull } from "@/components/scoring/score-entry";
import type { GameInput } from "@/lib/admin/game-input";
import type { ReferenceOptions } from "@/lib/reference/resolve";
import { ErrorText, LeagueCodeForm, field, primary } from "./controls";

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
  const [pending, start] = useTransition();
  const playerName = (id: number | null) => players.find((p) => p.id === id)?.name ?? "Player";

  const save = () =>
    start(async () => {
      const result = await completePlannedAction(plannedId, {
        firstPlayerId: game.firstPlayerId,
        scoring: game.scoring,
        seats: game.seats.map((seat) => ({
          rounds: seat.rounds,
          tacticsScored: seat.tacticsScored,
          manualScore: seat.manualScore,
        })),
      });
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
      <ScoreEntry game={game} setGame={setGame} playerName={playerName} reference={reference} />
      {needsCode && <LeagueCodeForm />}
      {errors && !needsCode && <ErrorText>{errors}</ErrorText>}
      <button type="button" className={primary} disabled={pending} onClick={save}>
        {pending ? "Saving…" : "Save scores and add the game"}
      </button>
      <p className="text-xs text-muted">The game then counts in the stats, like any other.</p>
    </div>
  );
}
