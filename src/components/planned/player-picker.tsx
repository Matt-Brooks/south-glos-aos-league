"use client";

import { useState, useTransition } from "react";
import { addPlayerAction } from "@/app/[game]/upcoming/actions";
import { ErrorText, LeagueCodeForm, field, secondary } from "./controls";
import { reach } from "@/lib/planned/reach";

const NEW_PLAYER = "new";

export interface PlannerPlayer {
  id: number;
  name: string;
}

/**
 * A dropdown of players with "Add a new player…". A new player is saved
 * straight away and then chosen.
 */
export function PlayerPicker({
  label,
  players,
  value,
  disabledId,
  disabled,
  onChange,
  onAdded,
}: {
  label: string;
  players: PlannerPlayer[];
  value: number | null;
  /** The other seat's player, who can't play both sides. */
  disabledId: number | null;
  disabled?: boolean;
  onChange: (playerId: number | null) => void;
  onAdded: (player: PlannerPlayer) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [pending, start] = useTransition();

  const add = () =>
    start(async () => {
      const result = await reach(() => addPlayerAction(name));
      if (!result.ok) {
        setError(result.error);
        setNeedsCode(!!result.needsCode);
        return;
      }
      setError(null);
      setAdding(false);
      setName("");
      onAdded(result.player);
      onChange(result.player.id);
    });

  return (
    <div className="space-y-2">
      <label className="block text-sm">
        <span className="mb-1 block font-medium">{label}</span>
        <select
          value={adding ? NEW_PLAYER : (value ?? "")}
          disabled={disabled || pending}
          onChange={(event) => {
            if (event.target.value === NEW_PLAYER) return setAdding(true);
            setAdding(false);
            onChange(event.target.value ? Number(event.target.value) : null);
          }}
          className={field}
        >
          <option value="">Choose a player</option>
          {players.map((player) => (
            <option key={player.id} value={player.id} disabled={player.id === disabledId}>
              {player.name}
            </option>
          ))}
          <option value={NEW_PLAYER}>Add a new player…</option>
        </select>
      </label>
      {adding && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="block min-w-0 flex-1 text-sm">
            <span className="mb-1 block font-medium">New player&apos;s name</span>
            <input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} className={field} />
          </label>
          <button type="button" className={secondary} disabled={pending || !name.trim()} onClick={add}>
            Add player
          </button>
        </div>
      )}
      {needsCode && <LeagueCodeForm />}
      {error && !needsCode && <ErrorText>{error}</ErrorText>}
    </div>
  );
}
