"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { checkListAction, lockSeatAction, setSeatPlayerAction } from "@/app/[game]/upcoming/actions";
import { CardSelects } from "@/components/admin/card-selects";
import type { SeatCheck } from "@/lib/planned/seat-check";
import type { ReferenceCard } from "@/lib/reference/resolve";
import { ErrorText, LeagueCodeForm, field, primary, secondary } from "./controls";
import { PlayerPicker, type PlannerPlayer } from "./player-picker";
import { reach } from "@/lib/planned/reach";

interface Draft {
  listText: string;
  cards: number[];
}

/**
 * One seat before its list is locked. The player is saved as soon as it's
 * chosen. The list draft stays on this phone, so nothing is shared until the
 * player locks it. One phone can fill in both seats.
 */
export function SeatForm({
  plannedId,
  seat,
  playerId,
  players: initialPlayers,
  cards,
  takenPlayerId,
}: {
  plannedId: number;
  seat: 1 | 2;
  /** The saved player for this seat, if chosen. */
  playerId: number | null;
  players: PlannerPlayer[];
  cards: ReferenceCard[];
  /** The other seat's player, who can't be chosen here. */
  takenPlayerId: number | null;
}) {
  const router = useRouter();
  const storageKey = `planned-seat:${plannedId}:${seat}`;
  const [players, setPlayers] = useState(initialPlayers);
  const [draft, setDraft] = useState<Draft>({ listText: "", cards: [] });
  const [check, setCheck] = useState<SeatCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [pending, start] = useTransition();

  // localStorage only exists in the browser, so the draft is restored after the first render.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<Draft>;
        setDraft({ listText: parsed.listText ?? "", cards: parsed.cards ?? [] });
      }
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

  const run = (work: () => Promise<{ ok: true } | { ok: false; error: string; needsCode?: boolean }>, then?: () => void) =>
    start(async () => {
      const result = await reach(work);
      if (!result.ok) {
        setError(result.error);
        setNeedsCode(!!result.needsCode);
        return;
      }
      setError(null);
      setNeedsCode(false);
      if (then) then();
      else router.refresh();
    });

  const choosePlayer = (id: number | null) => run(() => setSeatPlayerAction(plannedId, seat, id));

  const runCheck = () =>
    start(async () => {
      const result = await reach(() => checkListAction(plannedId, seat, draft.listText, draft.cards));
      if (!result.ok) {
        setError(result.error);
        setNeedsCode(!!result.needsCode);
        return;
      }
      setError(null);
      setCheck(result.check);
    });

  const label = `Player ${seat}`;
  const playerName = players.find((p) => p.id === playerId)?.name ?? label;
  return (
    <div className="space-y-3" data-testid={`seat-form-${seat}`}>
      <PlayerPicker
        label={label}
        players={players}
        value={playerId}
        disabledId={takenPlayerId}
        disabled={pending}
        onChange={choosePlayer}
        onAdded={(player) => setPlayers((list) => (list.some((p) => p.id === player.id) ? list : [...list, player]))}
      />

      {playerId === null ? (
        <p className="text-sm text-muted">Choose the player to add their list. Players can be chosen now and lists added later.</p>
      ) : (
        <>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">{playerName}&apos;s list</span>
            <textarea
              rows={8}
              value={draft.listText}
              onChange={(event) => save({ ...draft, listText: event.target.value })}
              placeholder="Paste the list from the Warhammer app or a list builder"
              className={`${field} font-display tabular-nums`}
            />
          </label>
          <p className="text-xs text-muted">Only this phone can see the list until both lists are locked.</p>

          {check?.needsCards && (
            <CardSelects label={playerName} cards={cards} value={draft.cards} onChange={(ids) => save({ ...draft, cards: ids })} />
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

          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondary} disabled={pending || !draft.listText.trim()} onClick={runCheck}>
              Check list
            </button>
            <button
              type="button"
              className={primary}
              disabled={pending || !check?.ok}
              onClick={() => run(() => lockSeatAction(plannedId, seat, draft.listText, draft.cards))}
            >
              {pending ? "Working…" : "Lock list"}
            </button>
          </div>
        </>
      )}

      {needsCode && <LeagueCodeForm />}
      {error && !needsCode && <ErrorText>{error}</ErrorText>}
    </div>
  );
}
