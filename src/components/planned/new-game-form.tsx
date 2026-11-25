"use client";

import { useState } from "react";
import { createPlannedGameAction } from "@/app/[game]/upcoming/actions";
import { DateAndPoints, primary, today, useAction } from "./controls";
import { PlayerPicker, type PlannerPlayer } from "./player-picker";

/** Plans a game: a date, points and, if known, the two players. Lists come later. */
export function NewPlannedGameForm({ players: initialPlayers }: { players: PlannerPlayer[] }) {
  const [date, setDate] = useState(today);
  const [points, setPoints] = useState(2000);
  const [players, setPlayers] = useState(initialPlayers);
  const [chosen, setChosen] = useState<(number | null)[]>([null, null]);
  const { run, pending, feedback, router } = useAction();
  const added = (player: PlannerPlayer) =>
    setPlayers((list) => (list.some((p) => p.id === player.id) ? list : [...list, player]));
  return (
    <form
      className="plate space-y-3 p-card"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => createPlannedGameAction(date, points, chosen), ({ id }) => router.push(`/aos/upcoming/${id}`));
      }}
    >
      <DateAndPoints date={date} points={points} onDate={setDate} onPoints={setPoints} />
      <div className="grid gap-3 sm:grid-cols-2">
        {[0, 1].map((index) => (
          <PlayerPicker
            key={index}
            label={`Player ${index + 1} (optional)`}
            players={players}
            value={chosen[index]}
            disabledId={chosen[1 - index]}
            onChange={(id) => setChosen((current) => current.map((value, i) => (i === index ? id : value)))}
            onAdded={added}
          />
        ))}
      </div>
      <p className="text-xs text-muted">Players can also be chosen later. Each player adds their list on the game&apos;s page.</p>
      {feedback}
      <button type="submit" className={primary} disabled={pending || !date}>
        {pending ? "Planning…" : "Plan the game"}
      </button>
    </form>
  );
}
