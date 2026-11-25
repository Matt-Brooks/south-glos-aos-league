"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { addPlayerAction, checkListAction, lockSeatAction } from "@/app/[game]/upcoming/actions";
import { CardSelects } from "@/components/admin/card-selects";
import type { SeatCheck } from "@/lib/planned/seat-check";
import type { ReferenceCard } from "@/lib/reference/resolve";
import { ErrorText, LeagueCodeForm, field, primary, secondary } from "./controls";

interface Draft {
  playerId: number | null;
  listText: string;
  cards: number[];
}

const NEW_PLAYER = "new";

/**
 * One seat before it's locked. The draft stays on this phone, so nothing is
 * shared until the player locks the list.
 */
export function SeatForm({
  plannedId,
  seat,
  players: initialPlayers,
  cards,
  takenPlayerId,
}: {
  plannedId: number;
  seat: 1 | 2;
  players: { id: number; name: string }[];
  cards: ReferenceCard[];
  /** The other seat's locked player, who can't be chosen here. */
  takenPlayerId: number | null;
}) {
  const router = useRouter();
  const storageKey = `planned-seat:${plannedId}:${seat}`;
  const [players, setPlayers] = useState(initialPlayers);
  const [draft, setDraft] = useState<Draft>({ playerId: null, listText: "", cards: [] });
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [check, setCheck] = useState<SeatCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [pending, start] = useTransition();

  // localStorage only exists in the browser, so the draft is restored after the first render.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) setDraft(JSON.parse(saved) as Draft);
    } catch {
      localStorage.removeItem(storageKey);
    }
  }, [storageKey]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const save = (next: Draft) => {
    setDraft(next);
    setCheck(null);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // A full or blocked store only loses the draft.
    }
  };

  const failed = (result: { error: string; needsCode?: boolean }) => {
    setError(result.error);
    setNeedsCode(!!result.needsCode);
  };

  const addPlayer = () =>
    start(async () => {
      const result = await addPlayerAction(newName);
      if (!result.ok) return failed(result);
      setError(null);
      setPlayers((list) => (list.some((p) => p.id === result.player.id) ? list : [...list, result.player]));
      save({ ...draft, playerId: result.player.id });
      setAdding(false);
      setNewName("");
    });

  const runCheck = () =>
    start(async () => {
      const result = await checkListAction(plannedId, draft.listText, draft.cards);
      if (!result.ok) return failed(result);
      setError(null);
      setCheck(result.check);
    });

  const lock = () =>
    start(async () => {
      const result = await lockSeatAction(plannedId, seat, draft.playerId, draft.listText, draft.cards);
      if (!result.ok) return failed(result);
      setError(null);
      router.refresh();
    });

  const label = `Player ${seat}`;
  return (
    <div className="space-y-3" data-testid={`seat-form-${seat}`}>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">{label}</span>
        <select
          value={adding ? NEW_PLAYER : (draft.playerId ?? "")}
          onChange={(event) => {
            if (event.target.value === NEW_PLAYER) return setAdding(true);
            setAdding(false);
            save({ ...draft, playerId: event.target.value ? Number(event.target.value) : null });
          }}
          className={field}
        >
          <option value="">Choose a player</option>
          {players.map((player) => (
            <option key={player.id} value={player.id} disabled={player.id === takenPlayerId}>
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
            <input value={newName} maxLength={40} onChange={(event) => setNewName(event.target.value)} className={field} />
          </label>
          <button type="button" className={secondary} disabled={pending || !newName.trim()} onClick={addPlayer}>
            Add player
          </button>
        </div>
      )}

      <label className="block text-sm">
        <span className="mb-1 block font-medium">{label}&apos;s list</span>
        <textarea
          rows={8}
          value={draft.listText}
          onChange={(event) => save({ ...draft, listText: event.target.value })}
          placeholder="Paste the list from the Warhammer app or a list builder"
          className={`${field} font-display tabular-nums`}
        />
      </label>
      <p className="text-xs text-muted">Only you can see this until both lists are locked.</p>

      {check?.needsCards && (
        <CardSelects label={label} cards={cards} value={draft.cards} onChange={(ids) => save({ ...draft, cards: ids })} />
      )}

      {check && (
        <div className="space-y-1 text-sm" data-testid={`seat-check-${seat}`} role="status">
          {check.faction && (
            <p>
              <span className="font-medium">{check.faction}</span>
              {check.points !== null && <span className="text-muted"> · {check.points} points</span>}
            </p>
          )}
          {check.cardIds.length === 2 && (
            <p className="text-muted">
              Tactic cards: {check.cardIds.map((id) => cards.find((c) => c.id === id)?.name ?? "Unknown").join(" and ")}
            </p>
          )}
          {check.unrecognisedCards.length > 0 && (
            <p className="text-muted">Not recognised: {check.unrecognisedCards.join(", ")}.</p>
          )}
          {check.warnings.map((warning) => (
            <p key={warning} className="text-muted">{warning}</p>
          ))}
          {check.problems.map((problem) => (
            <p key={problem} className="text-loss">{problem}</p>
          ))}
          {check.ok && <p className="font-medium text-win">Ready to lock.</p>}
        </div>
      )}

      {needsCode && <LeagueCodeForm />}
      {error && !needsCode && <ErrorText>{error}</ErrorText>}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={secondary} disabled={pending || !draft.listText.trim()} onClick={runCheck}>
          Check list
        </button>
        <button
          type="button"
          className={primary}
          disabled={pending || !check?.ok || draft.playerId === null}
          onClick={lock}
        >
          {pending ? "Working…" : "Lock list"}
        </button>
      </div>
      {check?.ok && draft.playerId === null && <p className="text-xs text-muted">Choose a player to lock the list.</p>}
    </div>
  );
}
