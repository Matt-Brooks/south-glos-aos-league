"use client";

import { put } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createScreenshotUpload, saveGameAction } from "@/app/admin/actions";
import { ConfidenceBadge } from "@/components/confidence-badge";
import type { Confidence } from "@/import/types";
import {
  HANDBOOK_YEARS,
  POINTS_LEVELS,
  ROUND_NUMBERS,
  TACTIC_VP,
  finalScore,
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
import { ListPreview } from "./list-preview";

export interface KeptList {
  id: number;
  name: string;
  points: number;
  confidence: Confidence | null;
  tactics: string[];
}

export interface WizardProps {
  csrf: string;
  gameId?: number;
  initial: GameInput;
  initialStatus?: SaveStatus;
  players: { id: number; name: string }[];
  factions: { id: number; name: string }[];
  battleplans: { name: string; handbookYear: string }[];
  keptLists?: Record<number, KeptList>;
  battleplanConfidence?: Confidence | null;
  allowMissingScores?: boolean;
}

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
  const { csrf, gameId, initial, players, factions, battleplans, keptLists = {} } = props;
  const router = useRouter();
  const storageKey = `aos-admin-draft:${gameId ?? "new"}`;
  const [game, setGame] = useState(initial);
  const [step, setStep] = useState(0);
  const [restored, setRestored] = useState(false);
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
        const parsed = JSON.parse(saved) as { game: GameInput; step: number };
        if (JSON.stringify(parsed.game) !== baseline.current) {
          setGame(parsed.game);
          setStep(Math.min(parsed.step, STEPS.length - 1));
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
      else localStorage.setItem(storageKey, JSON.stringify({ game, step }));
    }, 250);
    return () => clearTimeout(timer);
  }, [game, step, storageKey, draftLoaded]);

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
  const tacticOptions = (index: number) => {
    const seat = game.seats[index];
    const parsed = parsedLists[index];
    const fromList =
      seat.listMode === "keep"
        ? (keptLists[seat.playerId ?? -1]?.tactics ?? [])
        : parsed?.ok ? parsed.list.tactics : [];
    return [...new Set([...fromList, ...seat.tacticsScored.map((t) => t.tactic)])];
  };

  const stepError = (): string | null => {
    if (step === 0 && !game.playedOn) return "Enter the date.";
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
      seats: current.seats.map((seat) =>
        mode === "spearhead" ? { ...seat, listMode: "none", listId: null, listText: "", tacticsScored: [] } : seat,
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
    setStep(0);
    setRestored(false);
    setErrors([]);
  };

  const scores = game.seats.map((seat) => finalScore(seat, game.scoring));
  const plansForYear = battleplans.filter((plan) => !game.handbookYear || plan.handbookYear === game.handbookYear);
  const isNewPlan = !!game.battleplan.trim() && !plansForYear.some((plan) => plan.name === game.battleplan.trim());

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
            <input type="date" value={game.playedOn} onChange={(e) => update({ playedOn: e.target.value })} className={field} />
          </Field>
          <Field label="Mode">
            <select value={game.mode} disabled={gameId !== undefined} onChange={(e) => setMode(e.target.value as GameInput["mode"])} className={field}>
              <option value="standard">Standard</option>
              <option value="spearhead">Spearhead</option>
            </select>
          </Field>
          {!isSpearhead && (
            <>
              <Field label="Points level">
                <select value={game.pointsLevel ?? ""} onChange={(e) => update({ pointsLevel: numberOrNull(e.target.value) })} className={field}>
                  <option value="">Not recorded</option>
                  {POINTS_LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
                </select>
              </Field>
              <Field label="Handbook year">
                <select value={game.handbookYear ?? ""} onChange={(e) => update({ handbookYear: e.target.value || null })} className={field}>
                  <option value="">Not recorded</option>
                  {HANDBOOK_YEARS.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </Field>
              <Field label="Battleplan">
                <input list="battleplan-options" value={game.battleplan} onChange={(e) => update({ battleplan: e.target.value })} autoComplete="off" className={field} />
                <datalist id="battleplan-options">
                  {plansForYear.map((plan) => <option key={`${plan.name}-${plan.handbookYear}`} value={plan.name} />)}
                </datalist>
              </Field>
              {isNewPlan && <p className="text-xs text-foreground/70">This will add a new battleplan for {game.handbookYear ?? "the chosen handbook"}.</p>}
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
                      <button type="button" className={button} onClick={() => updateSeat(index, { listMode: "text", listId: null })}>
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
                        onChange={(e) => updateSeat(index, { listText: e.target.value, listMode: e.target.value.trim() ? "text" : "none", pointsOverride: false })}
                        className={`${field} font-mono`}
                      />
                    </Field>
                    {kept && (
                      <button type="button" className={button} onClick={() => updateSeat(index, { listMode: "keep", listId: kept.id, listText: "", pointsOverride: false })}>
                        Keep the existing list
                      </button>
                    )}
                    {parsed && <ListPreview result={parsed} override={seat.pointsOverride} onOverride={(value) => updateSeat(index, { pointsOverride: value })} />}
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
            <div><dt className="text-xs text-foreground/70">Mode</dt><dd className="capitalize">{game.mode}</dd></div>
            {!isSpearhead && <div><dt className="text-xs text-foreground/70">Points</dt><dd>{game.pointsLevel ?? "Not recorded"}</dd></div>}
            {!isSpearhead && <div><dt className="text-xs text-foreground/70">Handbook</dt><dd>{game.handbookYear ?? "Not recorded"}</dd></div>}
            {!isSpearhead && <div><dt className="text-xs text-foreground/70">Battleplan</dt><dd className="break-words">{game.battleplan || "Not recorded"}</dd></div>}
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
