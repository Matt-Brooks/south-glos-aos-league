"use client";

import { useRouter } from "next/navigation";
import { GAME_LABELS, gameOfMode } from "@/lib/game-scope";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createScreenshotUpload, saveGameAction } from "@/app/admin/actions";
import { ConfidenceBadge } from "@/components/confidence-badge";
import type { Confidence } from "@/import/types";
import {
  POINTS_LEVELS,
  ROUND_NUMBERS,
  TACTIC_VP,
  finalScore,
  isRealDate,
  roundTotal,
  runningTotals,
  validateGame,
  type GameInput,
  type RoundInput,
  type SaveStatus,
  type ScoringMode,
  type SeatInput,
} from "@/lib/admin/game-input";
import { parseList } from "@/lib/list-parser";
import {
  cardProblems,
  defaultHandbookYear,
  matchPastedNames,
  type ReferenceOptions,
} from "@/lib/reference/resolve";
import { CardSelects } from "./card-selects";
import { ListPreview } from "./list-preview";

export interface KeptList {
  id: number;
  name: string;
  points: number;
  confidence: Confidence | null;
  tactics: string[];
  /** False for an imported list whose source records no cards. */
  hasCards: boolean;
}

export interface WizardProps {
  csrf: string;
  gameId?: number;
  initial: GameInput;
  initialStatus?: SaveStatus;
  players: { id: number; name: string }[];
  factions: { id: number; name: string }[];
  reference: ReferenceOptions;
  keptLists?: Record<number, KeptList>;
  battleplanConfidence?: Confidence | null;
  allowMissingScores?: boolean;
}

const GAME_CHOICES = [
  { mode: "standard", game: "aos" },
  { mode: "spearhead", game: "spearhead" },
] as const;

const STEPS = ["Game", "Players", "Lists", "Scores", "Screenshots", "Review"];
const field = "w-full rounded border border-black/20 bg-background px-2 py-2 text-base dark:border-white/25";
const button = "min-h-11 rounded border border-black/20 px-4 text-sm font-medium disabled:opacity-50 dark:border-white/25";
const primary = "min-h-11 rounded bg-foreground px-4 text-sm font-medium text-background disabled:opacity-50";

const numberOrNull = (value: string) => {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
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
      className="h-11 w-full min-w-0 rounded border border-black/20 bg-background px-1 text-center text-base dark:border-white/25"
    />
  );
}

export function GameWizard(props: WizardProps) {
  const { csrf, gameId, initial, players, factions, reference, keptLists = {} } = props;
  const router = useRouter();
  // Versioned, because older drafts stored free-text battleplans.
  const storageKey = `aos-admin-draft:v2:${gameId ?? "new"}`;
  const [game, setGame] = useState(initial);
  const [step, setStep] = useState(0);
  // A new game starts by asking which game it is. A saved game's is fixed.
  const [gameChosen, setGameChosen] = useState(gameId !== undefined);
  const [restored, setRestored] = useState(false);
  // Until the admin picks a handbook, it follows the date.
  const [handbookOverridden, setHandbookOverridden] = useState(
    initial.mode === "standard" &&
      initial.handbookYear !== defaultHandbookYear(initial.playedOn, reference.handbooks),
  );
  const [handbookNotice, setHandbookNotice] = useState<string | null>(null);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [pending, start] = useTransition();
  const baseline = useRef(JSON.stringify(initial));
  // Stops a pending autosave bringing back a draft that was just saved.
  const finished = useRef(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as { game: GameInput; step: number; handbookOverridden?: boolean };
        if (JSON.stringify(parsed.game) !== baseline.current) {
          setGame(parsed.game);
          setGameChosen(true);
          setStep(Math.min(parsed.step, STEPS.length - 1));
          if (parsed.handbookOverridden !== undefined) setHandbookOverridden(parsed.handbookOverridden);
          setRestored(true);
        }
      }
    } catch {
      localStorage.removeItem(storageKey);
    }
    setDraftLoaded(true);
  }, [storageKey]);

  useEffect(() => {
    if (!draftLoaded) return;
    const timer = setTimeout(() => {
      if (finished.current) return;
      if (JSON.stringify(game) === baseline.current) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify({ game, step, handbookOverridden }));
    }, 250);
    return () => clearTimeout(timer);
  }, [game, step, storageKey, draftLoaded, handbookOverridden]);

  const update = (patch: Partial<GameInput>) => setGame((current) => ({ ...current, ...patch }));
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

  const isSpearhead = game.mode === "spearhead";
  const visibleSteps = useMemo(
    () => STEPS.map((_, index) => index).filter((index) => !isSpearhead || index !== 2),
    [isSpearhead],
  );
  const position = Math.max(visibleSteps.indexOf(step), 0);
  const playerName = (id: number | null) => players.find((p) => p.id === id)?.name ?? "Player";
  const parsedLists = game.seats.map((seat) => (seat.listMode === "text" ? parseList(seat.listText) : null));
  const pastedNames = parsedLists.map((parsed) =>
    parsed?.ok ? matchPastedNames(parsed.list, game.handbookYear, reference) : null,
  );
  const plansForYear = reference.battleplans.filter((plan) => plan.handbookYear === game.handbookYear);
  const cardsForYear = reference.cards.filter((card) => card.handbookYear === game.handbookYear);
  const tables = [...new Set(plansForYear.map((plan) => plan.tableNumber))];
  const listsWithoutCards = new Set(
    Object.values(keptLists).filter((list) => !list.hasCards).map((list) => list.id),
  );
  const tacticOptions = (index: number) => {
    const seat = game.seats[index];
    const fromCards = seat.tacticCardIds.flatMap(
      (id) => reference.cards.find((card) => card.id === id)?.name ?? [],
    );
    return [...new Set([...fromCards, ...seat.tacticsScored.map((t) => t.tactic)])];
  };

  /** Moves the game to a handbook, dropping choices that don't belong to it. */
  const withHandbook = (current: GameInput, handbookYear: string | null): GameInput => {
    const planFits = reference.battleplans.some(
      (plan) => plan.id === current.battleplanId && plan.handbookYear === handbookYear,
    );
    const seats = current.seats.map((seat) => {
      const parsed = seat.listMode === "text" ? parseList(seat.listText) : null;
      const tacticCardIds = parsed?.ok
        ? matchPastedNames(parsed.list, handbookYear, reference).recognisedCardIds.slice(0, 2)
        : seat.tacticCardIds.filter((id) =>
            reference.cards.some((card) => card.id === id && card.handbookYear === handbookYear),
          );
      const names = tacticCardIds.flatMap((id) => reference.cards.find((c) => c.id === id)?.name ?? []);
      return {
        ...seat,
        tacticCardIds,
        tacticsScored: seat.tacticsScored.filter((t) => names.includes(t.tactic)),
      };
    }) as [SeatInput, SeatInput];
    const cleared =
      (current.battleplanId !== null && !planFits) ||
      current.seats.some((seat, i) => seat.tacticCardIds.some((id) => !seats[i].tacticCardIds.includes(id)));
    setHandbookNotice(
      cleared && handbookYear
        ? `Switched to ${handbookYear}. Choices from the other handbook were cleared, so check the battleplan and tactic cards.`
        : null,
    );
    return { ...current, handbookYear, battleplanId: planFits ? current.battleplanId : null, seats };
  };

  const changeDate = (playedOn: string) => {
    const year = isRealDate(playedOn) ? defaultHandbookYear(playedOn, reference.handbooks) : null;
    setGame(
      !handbookOverridden && game.mode === "standard" && year && year !== game.handbookYear
        ? withHandbook({ ...game, playedOn }, year)
        : { ...game, playedOn },
    );
  };

  const changeHandbook = (year: string) => {
    setHandbookOverridden(year !== defaultHandbookYear(game.playedOn, reference.handbooks));
    setGame(withHandbook(game, year));
  };

  const changeListText = (index: number, listText: string) => {
    const parsed = listText.trim() ? parseList(listText) : null;
    const names = parsed?.ok ? matchPastedNames(parsed.list, game.handbookYear, reference) : null;
    setGame((current) => {
      const seats = [...current.seats] as [SeatInput, SeatInput];
      seats[index] = {
        ...seats[index],
        listText,
        listMode: listText.trim() ? "text" : "none",
        listId: null,
        pointsOverride: false,
        tacticCardIds: names?.recognisedCardIds.slice(0, 2) ?? [],
      };
      return { ...current, seats, battleplanId: current.battleplanId ?? names?.battleplanId ?? null };
    });
  };

  const stepError = (): string | null => {
    if (step === 0 && !game.playedOn) return "Enter the date.";
    if (step === 0 && !isSpearhead && !game.handbookYear) return "Choose a handbook year.";
    if (step === 1) {
      const [a, b] = game.seats;
      if (a.playerId === null || b.playerId === null) return "Choose both players.";
      if (a.playerId === b.playerId) return "The two players must be different.";
      if (game.firstPlayerId !== null && game.firstPlayerId !== a.playerId && game.firstPlayerId !== b.playerId) {
        return "The first player isn't one of these players.";
      }
    }
    if (step === 2) {
      for (const [index, seat] of game.seats.entries()) {
        const parsed = parsedLists[index];
        if (seat.listMode !== "text" || !parsed) continue;
        const who = playerName(seat.playerId);
        if (!parsed.ok) return `${who}: ${parsed.error}`;
        if (!parsed.list.faction) return `${who}: unrecognised faction.`;
        if (!parsed.pointsMatch && !seat.pointsOverride) return `${who}: the points don't add up. Fix them or tick the override.`;
        if (parsed.list.handbookYear && parsed.list.handbookYear !== game.handbookYear) {
          return `${who}: this list is for handbook ${parsed.list.handbookYear}, but the game is ${game.handbookYear}.`;
        }
        if (pastedNames[index]?.battleplanUnrecognised && game.battleplanId === null) {
          return `${who}: pick the right battleplan for "${pastedNames[index]?.battleplan}".`;
        }
      }
      for (const seat of game.seats) {
        if (seat.listMode === "none") continue;
        const problem = cardProblems(
          playerName(seat.playerId),
          seat.tacticCardIds,
          game.handbookYear,
          reference,
          seat.listMode === "keep" && seat.listId !== null && listsWithoutCards.has(seat.listId),
        )[0];
        if (problem) return problem;
      }
    }
    return null;
  };

  const go = (delta: number) => {
    if (delta > 0) {
      const problem = stepError();
      if (problem) {
        setErrors([problem]);
        return;
      }
    }
    setErrors([]);
    setStep(visibleSteps[Math.min(Math.max(position + delta, 0), visibleSteps.length - 1)]);
    window.scrollTo({ top: 0 });
  };

  const setMode = (mode: GameInput["mode"]) =>
    setGame((current) => ({
      ...current,
      mode,
      scoring: mode === "spearhead" ? "manual" : current.scoring,
      handbookYear:
        mode === "spearhead" ? null : defaultHandbookYear(current.playedOn, reference.handbooks),
      battleplanId: mode === "spearhead" ? null : current.battleplanId,
      seats: current.seats.map((seat) =>
        mode === "spearhead"
          ? { ...seat, listMode: "none", listId: null, listText: "", tacticCardIds: [], tacticsScored: [] }
          : seat,
      ) as [SeatInput, SeatInput],
    }));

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

  const upload = async (kind: "plan" | "score", file: File) => {
    setUploading(true);
    setErrors([]);
    try {
      const ticket = await createScreenshotUpload(csrf, file.type, file.size);
      if (!ticket.ok) {
        setErrors([ticket.error]);
        return;
      }
      const { put } = await import("@vercel/blob/client");
      const blob = await put(ticket.pathname, file, {
        access: "public",
        token: ticket.token,
        contentType: file.type,
      });
      setGame((current) => ({
        ...current,
        screenshots: [...current.screenshots, { kind, url: blob.url }],
      }));
    } catch {
      setErrors(["The upload failed. Check your connection and try again."]);
    } finally {
      setUploading(false);
    }
  };

  const save = (status: SaveStatus) => {
    const problems = validateGame(game, status, {
      allowMissingScores: props.allowMissingScores,
      existingScreenshots: initial.screenshots.map((shot) => shot.url),
      reference,
      listsWithoutCards,
    });
    if (problems.length > 0) {
      setErrors(problems);
      return;
    }
    start(async () => {
      const result = await saveGameAction(csrf, game, status, gameId);
      if (!result.ok) {
        setErrors(result.errors);
        return;
      }
      finished.current = true;
      localStorage.removeItem(storageKey);
      router.push(`/admin/games?saved=${result.id}`);
      router.refresh();
    });
  };

  const discard = () => {
    localStorage.removeItem(storageKey);
    setGame(JSON.parse(baseline.current) as GameInput);
    setGameChosen(gameId !== undefined);
    setStep(0);
    setRestored(false);
    setErrors([]);
  };

  const scores = game.seats.map((seat) => finalScore(seat, game.scoring));
  const planSelect = (label: string) => (
    <Field label={label}>
      <select
        value={game.battleplanId ?? ""}
        onChange={(e) => update({ battleplanId: numberOrNull(e.target.value) })}
        className={field}
      >
        <option value="">Not recorded</option>
        {tables.map((table) => (
          <optgroup key={table} label={`Table ${table}`}>
            {plansForYear
              .filter((plan) => plan.tableNumber === table)
              .map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
          </optgroup>
        ))}
      </select>
    </Field>
  );

  if (!gameChosen) {
    return (
      <section className="space-y-3" data-ready={draftLoaded ? "true" : undefined} data-testid="game-choice">
        <h2 className="text-lg font-semibold">Which game was it?</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {GAME_CHOICES.map((choice) => (
            <button
              key={choice.mode}
              type="button"
              onClick={() => {
                setMode(choice.mode);
                setGameChosen(true);
              }}
              className="min-h-14 rounded-lg border border-foreground px-4 font-semibold"
            >
              {GAME_LABELS[choice.game]}
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-4" data-ready={draftLoaded ? "true" : undefined}>
      <div>
        <p className="text-sm font-medium" data-testid="wizard-step">
          Step {position + 1} of {visibleSteps.length}: {STEPS[step]}
        </p>
        <div className="mt-1 flex gap-1" aria-hidden>
          {visibleSteps.map((index, i) => (
            <span key={index} className={`h-1.5 flex-1 rounded ${i <= position ? "bg-foreground" : "bg-black/10 dark:bg-white/15"}`} />
          ))}
        </div>
      </div>

      {restored && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded bg-black/[.05] px-3 py-2 text-sm dark:bg-white/10">
          <span>Restored your unsaved draft.</span>
          <button type="button" onClick={discard} className="underline underline-offset-2">
            Discard it
          </button>
        </div>
      )}

      {step === 0 && (
        <section className="space-y-3">
          <Field label="Date played">
            <input type="date" value={game.playedOn} onChange={(e) => changeDate(e.target.value)} className={field} />
          </Field>
          <p className="flex items-center justify-between gap-2 text-sm" data-testid="wizard-game">
            <span><span className="text-foreground/70">Game: </span><span className="font-semibold">{GAME_LABELS[gameOfMode(game.mode)]}</span></span>
            {gameId === undefined && (
              <button type="button" onClick={() => setGameChosen(false)} className="underline underline-offset-2">
                Change game
              </button>
            )}
          </p>
          {!isSpearhead && (
            <>
              <Field label="Points level">
                <select value={game.pointsLevel ?? ""} onChange={(e) => update({ pointsLevel: numberOrNull(e.target.value) })} className={field}>
                  <option value="">Not recorded</option>
                  {POINTS_LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
                </select>
              </Field>
              <Field label="Handbook year">
                <select value={game.handbookYear ?? ""} onChange={(e) => changeHandbook(e.target.value)} className={field}>
                  {game.handbookYear === null && <option value="">Choose a handbook</option>}
                  {reference.handbooks.map((handbook) => <option key={handbook.season} value={handbook.season}>{handbook.season}</option>)}
                </select>
              </Field>
              {handbookNotice && <p role="status" data-testid="handbook-notice" className="text-xs">{handbookNotice}</p>}
              {planSelect("Battleplan")}
              {props.battleplanConfidence && (
                <p className="flex items-center gap-2 text-xs">
                  Recorded plan match: <ConfidenceBadge confidence={props.battleplanConfidence} label="Battleplan match" />
                </p>
              )}
            </>
          )}
          <Field label="First player">
            <select value={game.firstPlayerId ?? ""} onChange={(e) => update({ firstPlayerId: numberOrNull(e.target.value) })} className={field}>
              <option value="">Not recorded</option>
              {players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
            </select>
          </Field>
        </section>
      )}

      {step === 1 && (
        <section className="space-y-4">
          {game.seats.map((seat, index) => (
            <fieldset key={index} className="space-y-3 rounded border border-black/10 p-3 dark:border-white/15">
              <legend className="px-1 text-sm font-semibold">Player {index + 1}</legend>
              <Field label={`Player ${index + 1} name`}>
                <select value={seat.playerId ?? ""} onChange={(e) => {
                  const playerId = numberOrNull(e.target.value);
                  // A saved list belongs to its player, so it can't follow a swap.
                  const kept = playerId === null ? undefined : keptLists[playerId];
                  updateSeat(
                    index,
                    seat.listMode === "keep"
                      ? { playerId, listMode: kept ? "keep" : "none", listId: kept?.id ?? null }
                      : { playerId },
                  );
                }} className={field}>
                  <option value="">Choose a player</option>
                  {players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
                </select>
              </Field>
              <Field label={`Player ${index + 1} faction`}>
                <select value={seat.factionId ?? ""} onChange={(e) => updateSeat(index, { factionId: numberOrNull(e.target.value) })} className={field}>
                  <option value="">Choose a faction</option>
                  {factions.map((faction) => <option key={faction.id} value={faction.id}>{faction.name}</option>)}
                </select>
              </Field>
            </fieldset>
          ))}
        </section>
      )}

      {step === 2 && (
        <section className="space-y-5">
          {game.seats.map((seat, index) => {
            const kept = keptLists[seat.playerId ?? -1];
            const parsed = parsedLists[index];
            return (
              <div key={index} className="space-y-2">
                <h2 className="font-semibold">{playerName(seat.playerId)}&apos;s list</h2>
                {seat.listMode === "keep" && kept ? (
                  <div className="space-y-2 rounded border border-black/10 p-3 text-sm dark:border-white/15">
                    <p className="break-words">{kept.name} · {kept.points} pts</p>
                    <ConfidenceBadge confidence={kept.confidence ?? "None"} label="List match" />
                    <div>
                      <button type="button" className={button} onClick={() => updateSeat(index, { listMode: "text", listId: null, tacticCardIds: [] })}>
                        Replace with pasted list
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <Field label={`Paste ${playerName(seat.playerId)}'s army list`}>
                      <textarea
                        value={seat.listText}
                        rows={7}
                        onChange={(e) => changeListText(index, e.target.value)}
                        className={`${field} font-mono`}
                      />
                    </Field>
                    {kept && (
                      <button type="button" className={button} onClick={() => updateSeat(index, { listMode: "keep", listId: kept.id, listText: "", pointsOverride: false, tacticCardIds: initial.seats.find((s) => s.listId === kept.id)?.tacticCardIds ?? [] })}>
                        Keep the existing list
                      </button>
                    )}
                    {parsed && <ListPreview result={parsed} names={pastedNames[index]} override={seat.pointsOverride} onOverride={(value) => updateSeat(index, { pointsOverride: value })} />}
                    {pastedNames[index]?.battleplanUnrecognised && planSelect(`Battleplan for ${playerName(seat.playerId)}'s list`)}
                  </>
                )}
                {seat.listMode !== "none" && (
                  <>
                    <CardSelects
                      label={playerName(seat.playerId)}
                      cards={cardsForYear}
                      value={seat.tacticCardIds}
                      onChange={(tacticCardIds) => {
                        const names = tacticCardIds.flatMap((id) => reference.cards.find((c) => c.id === id)?.name ?? []);
                        updateSeat(index, {
                          tacticCardIds,
                          tacticsScored: seat.tacticsScored.filter((t) => names.includes(t.tactic)),
                        });
                      }}
                    />
                    {seat.listMode === "keep" && seat.listId !== null && listsWithoutCards.has(seat.listId) && seat.tacticCardIds.length === 0 && (
                      <p className="text-xs text-foreground/70">No cards are recorded for this imported list, so they can stay blank.</p>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </section>
      )}

      {step === 3 && (
        <section className="space-y-4">
          {!isSpearhead && (
            <Field label="How were scores recorded?">
              <select value={game.scoring} onChange={(e) => update({ scoring: e.target.value as ScoringMode })} className={field}>
                <option value="split">Objectives and tactics per round</option>
                <option value="totals">Round totals only</option>
                <option value="manual">Final score only (rounds unknown)</option>
              </select>
            </Field>
          )}
          {game.scoring === "manual" ? (
            game.seats.map((seat, index) => (
              <Field key={index} label={`${playerName(seat.playerId)} final score`}>
                <input type="number" inputMode="numeric" min={0} value={seat.manualScore ?? ""} onChange={(e) => updateSeat(index, { manualScore: numberOrNull(e.target.value) })} className={field} />
              </Field>
            ))
          ) : (
            ROUND_NUMBERS.map((round) => (
              <fieldset key={round} className="space-y-2 rounded border border-black/10 p-3 dark:border-white/15">
                <legend className="px-1 text-sm font-semibold">Round {round}</legend>
                {game.seats.map((seat, index) => {
                  const name = playerName(seat.playerId);
                  const cell = seat.rounds[round - 1];
                  const options = tacticOptions(index);
                  return (
                    <div key={index} className="space-y-1">
                      <p className="flex justify-between text-sm font-medium">
                        <span>{name}</span>
                        <span className="tabular-nums text-foreground/70">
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
                      {game.scoring === "split" && options.map((tactic) => (
                        <label key={tactic} className="flex min-h-11 items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="size-5"
                            checked={seat.tacticsScored.some((t) => t.tactic === tactic && t.round === round)}
                            onChange={() => toggleTactic(index, tactic, round)}
                          />
                          {tactic}
                        </label>
                      ))}
                    </div>
                  );
                })}
              </fieldset>
            ))
          )}
          <p data-testid="final-score" className="rounded bg-black/[.05] px-3 py-2 text-sm font-semibold dark:bg-white/10">
            Final: {game.seats.map((seat, index) => `${playerName(seat.playerId)} ${scores[index] ?? "–"}`).join(" v ")}
          </p>
        </section>
      )}

      {step === 4 && (
        <section className="space-y-4">
          {(["plan", "score"] as const).map((kind) => (
            <Field key={kind} label={kind === "plan" ? "Plan card screenshot" : "Score screen screenshot"}>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={uploading}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void upload(kind, file);
                }}
                className="block w-full text-sm"
              />
            </Field>
          ))}
          {uploading && <p role="status" className="text-sm">Uploading…</p>}
          {game.screenshots.length > 0 && (
            <ul className="space-y-2">
              {game.screenshots.map((shot) => (
                <li key={shot.url} className="flex items-center justify-between gap-2 text-sm">
                  <a href={shot.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                    {shot.kind === "plan" ? "Plan card" : "Score screen"}
                  </a>
                  <button type="button" className={button} onClick={() => update({ screenshots: game.screenshots.filter((s) => s !== shot) })}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {step === 5 && (
        <section className="space-y-3 text-sm" data-testid="review">
          <dl className="grid grid-cols-2 gap-2">
            <div><dt className="text-xs text-foreground/70">Date</dt><dd>{game.playedOn}</dd></div>
            <div><dt className="text-xs text-foreground/70">Game</dt><dd>{GAME_LABELS[gameOfMode(game.mode)]}</dd></div>
            {!isSpearhead && <div><dt className="text-xs text-foreground/70">Points</dt><dd>{game.pointsLevel ?? "Not recorded"}</dd></div>}
            {!isSpearhead && <div><dt className="text-xs text-foreground/70">Handbook</dt><dd>{game.handbookYear ?? "Not recorded"}</dd></div>}
            {!isSpearhead && <div><dt className="text-xs text-foreground/70">Battleplan</dt><dd className="break-words">{plansForYear.find((plan) => plan.id === game.battleplanId)?.name ?? "Not recorded"}</dd></div>}
            <div><dt className="text-xs text-foreground/70">First player</dt><dd>{game.firstPlayerId === null ? "Not recorded" : playerName(game.firstPlayerId)}</dd></div>
          </dl>
          <ul className="divide-y divide-black/10 rounded border border-black/10 dark:divide-white/15 dark:border-white/15">
            {game.seats.map((seat, index) => {
              const parsed = parsedLists[index];
              const listLabel = seat.listMode === "keep"
                ? keptLists[seat.playerId ?? -1]?.name ?? "Existing list"
                : parsed?.ok ? parsed.list.name : "No list";
              return (
                <li key={index} className="p-2">
                  <p className="font-medium">{playerName(seat.playerId)}: {scores[index] ?? "no score"}</p>
                  <p className="text-xs text-foreground/70 break-words">
                    {factions.find((f) => f.id === seat.factionId)?.name ?? "No faction"} · {listLabel}
                  </p>
                  {seat.listMode !== "none" && (
                    <p className="text-xs text-foreground/70 break-words">
                      Cards: {seat.tacticCardIds.map((id) => reference.cards.find((c) => c.id === id)?.name).join(", ") || "not recorded"}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <Field label="Notes">
            <textarea value={game.notes} rows={3} onChange={(e) => update({ notes: e.target.value })} className={field} />
          </Field>
          <p className="text-xs text-foreground/70">Drafts stay private. Confirmed games appear on the public site and count in the stats.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" disabled={pending} onClick={() => save("draft")} className={button}>Save as draft</button>
            <button type="button" disabled={pending} onClick={() => save("confirmed")} className={primary}>{pending ? "Saving…" : "Save as confirmed"}</button>
          </div>
        </section>
      )}

      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 rounded border border-red-700/40 p-2 text-sm text-red-700 dark:text-red-400">
          {errors.map((error) => <li key={error}>{error}</li>)}
        </ul>
      )}

      <div className="flex justify-between gap-2">
        <button type="button" onClick={() => go(-1)} disabled={position === 0} className={button}>Back</button>
        {position < visibleSteps.length - 1 && <button type="button" onClick={() => go(1)} className={primary}>Next</button>}
      </div>
    </div>
  );
}
