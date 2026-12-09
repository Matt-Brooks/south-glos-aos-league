import { parseList } from "../list-parser";
import {
  cardProblems,
  matchPastedNames,
  planProblem,
  type ReferenceOptions,
} from "../reference/resolve";
import { VP_PER_TACTIC } from "../tactics/levels";


export const POINTS_LEVELS = [1000, 1250, 1500, 2000] as const;
export const ROUND_NUMBERS = [1, 2, 3, 4, 5] as const;
export const TACTIC_VP = VP_PER_TACTIC;
const MAX_ROUND_VP = 100;
const MAX_FINAL_SCORE = 500;

/** split: objectives and tactics. totals: round totals only. manual: final score only. */
export type ScoringMode = "split" | "totals" | "manual";
export type SaveStatus = "draft" | "confirmed";

export interface RoundInput {
  objectives: number | null;
  tactics: number | null;
  total: number | null;
}

export interface SeatInput {
  playerId: number | null;
  factionId: number | null;
  /** keep: the list already on this game. text: parse the pasted text. */
  listMode: "none" | "keep" | "text";
  listId: number | null;
  listText: string;
  /** IDs from battle_tactic_cards, chosen in the dropdowns. */
  tacticCardIds: number[];
  pointsOverride: boolean;
  rounds: RoundInput[];
  tacticsScored: { tactic: string; round: number }[];
  manualScore: number | null;
}

export interface GameInput {
  /** Makes a repeated submit of the same new game harmless. */
  draftId: string;
  playedOn: string;
  mode: "standard" | "spearhead";
  pointsLevel: number | null;
  handbookYear: string | null;
  /** An ID from battleplans, chosen in the dropdown. */
  battleplanId: number | null;
  firstPlayerId: number | null;
  scoring: ScoringMode;
  seats: [SeatInput, SeatInput];
  screenshots: { kind: "plan" | "score"; url: string }[];
  notes: string;
}

export const emptyRounds = (): RoundInput[] =>
  ROUND_NUMBERS.map(() => ({ objectives: null, tactics: null, total: null }));

const emptySeat = (): SeatInput => ({
  playerId: null,
  factionId: null,
  listMode: "none",
  listId: null,
  listText: "",
  tacticCardIds: [],
  pointsOverride: false,
  rounds: emptyRounds(),
  tacticsScored: [],
  manualScore: null,
});

export function emptyGameInput(
  draftId: string,
  today: string,
  handbookYear: string | null,
): GameInput {
  return {
    draftId,
    playedOn: today,
    mode: "standard",
    pointsLevel: 2000,
    handbookYear,
    battleplanId: null,
    firstPlayerId: null,
    scoring: "split",
    seats: [emptySeat(), emptySeat()],
    screenshots: [],
    notes: "",
  };
}

/** A round's VP, or null until every box for that round is filled in. */
export function roundTotal(round: RoundInput, scoring: ScoringMode): number | null {
  if (scoring === "split") {
    return round.objectives === null || round.tactics === null
      ? null
      : round.objectives + round.tactics;
  }
  return scoring === "totals" ? round.total : null;
}

export function runningTotals(seat: SeatInput, scoring: ScoringMode): number[] {
  let sum = 0;
  return seat.rounds.map((round) => (sum += roundTotal(round, scoring) ?? 0));
}

export function finalScore(seat: SeatInput, scoring: ScoringMode): number | null {
  if (scoring === "manual") return seat.manualScore;
  const totals = seat.rounds
    .map((round) => roundTotal(round, scoring))
    .filter((total): total is number => total !== null);
  return totals.length === 0 ? null : totals.reduce((a, b) => a + b, 0);
}

export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function isBlobScreenshotUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname.endsWith(".public.blob.vercel-storage.com") &&
      url.pathname.startsWith("/screenshots/")
    );
  } catch {
    return false;
  }
}

export interface ValidationContext {
  /** Imported games can record a result with no score or faction. */
  allowMissingScores?: boolean;
  /** Screenshots already on the game, which may predate Blob. */
  existingScreenshots?: string[];
  /** The reference tables. The server always passes these. */
  reference?: ReferenceOptions;
  /** Kept imported lists whose source records no tactic cards. */
  listsWithoutCards?: Set<number>;
}

/** Every reason this game can't be saved. Runs in the browser and on the server. */
export function validateGame(
  input: GameInput,
  status: SaveStatus,
  context: ValidationContext = {},
): string[] {
  const errors: string[] = [];
  if (!isRealDate(input.playedOn)) errors.push("Enter a valid date.");

  const [a, b] = input.seats;
  if (a.playerId === null || b.playerId === null) {
    errors.push("Choose both players.");
  } else if (a.playerId === b.playerId) {
    errors.push("The two players must be different.");
  }
  if (
    input.firstPlayerId !== null &&
    input.firstPlayerId !== a.playerId &&
    input.firstPlayerId !== b.playerId
  ) {
    errors.push("The first player must be one of the two players.");
  }

  if (input.mode === "standard") {
    if (input.pointsLevel !== null && !POINTS_LEVELS.includes(input.pointsLevel as 1000)) {
      errors.push("Choose a valid points level.");
    }
    if (!input.handbookYear) errors.push("Choose a handbook year.");
    else if (context.reference && !context.reference.handbooks.some((h) => h.season === input.handbookYear)) {
      errors.push("Choose a valid handbook year.");
    }
    if (context.reference) {
      const problem = planProblem(input.battleplanId, input.handbookYear, context.reference);
      if (problem) errors.push(problem);
    }
  } else if (
    input.seats.some((seat) => seat.listMode !== "none" || seat.tacticCardIds.length > 0) ||
    input.scoring !== "manual" ||
    input.battleplanId !== null
  ) {
    errors.push("Spearhead games have no lists, battleplan, tactic cards or round scores.");
  }

  input.seats.forEach((seat, index) => {
    const who = `Player ${index + 1}`;
    if (seat.listMode === "text") {
      const parsed = parseList(seat.listText);
      if (!parsed.ok) errors.push(`${who}'s list: ${parsed.error}`);
      else {
        if (!parsed.list.faction) {
          errors.push(`${who}'s list has an unrecognised faction "${parsed.list.recordedFaction}".`);
        }
        if (!parsed.pointsMatch && !seat.pointsOverride) {
          errors.push(
            `${who}'s list states ${parsed.list.points} points but adds up to ${parsed.calculatedPoints}. Fix it or tick the override.`,
          );
        }
        if (parsed.list.handbookYear && parsed.list.handbookYear !== input.handbookYear) {
          errors.push(`${who}'s list is for handbook ${parsed.list.handbookYear}, but this game is ${input.handbookYear}.`);
        }
        if (context.reference && input.battleplanId === null) {
          const names = matchPastedNames(parsed.list, input.handbookYear, context.reference);
          if (names.battleplanUnrecognised) {
            errors.push(`${who}'s list names an unrecognised battleplan "${names.battleplan}". Pick the right one.`);
          }
        }
      }
    }
    if (seat.listMode === "none" && seat.tacticCardIds.length > 0) {
      errors.push(`${who} has tactic cards but no list.`);
    }
    if (context.reference && seat.listMode !== "none") {
      errors.push(
        ...cardProblems(
          who,
          seat.tacticCardIds,
          input.handbookYear,
          context.reference,
          seat.listMode === "keep" && seat.listId !== null && !!context.listsWithoutCards?.has(seat.listId),
        ),
      );
    }
    if (seat.listMode === "keep" && seat.listId === null) {
      errors.push(`${who} has no existing list to keep.`);
    }

    const cells = seat.rounds.flatMap((r) => [r.objectives, r.tactics, r.total]);
    if (cells.some((v) => v !== null && (!Number.isInteger(v) || v < 0 || v > MAX_ROUND_VP))) {
      errors.push(`${who} has a round score out of range.`);
    }
    if (
      seat.manualScore !== null &&
      (!Number.isInteger(seat.manualScore) || seat.manualScore < 0 || seat.manualScore > MAX_FINAL_SCORE)
    ) {
      errors.push(`${who}'s final score is out of range.`);
    }

    if (input.scoring === "split" && seat.tacticsScored.length > 0) {
      for (const n of ROUND_NUMBERS) {
        const vp = seat.rounds[n - 1].tactics;
        const cards = seat.tacticsScored.filter((t) => t.round === n).length;
        if (vp !== null && vp !== cards * TACTIC_VP) {
          errors.push(`${who} round ${n}: ${cards} tactics ticked but ${vp} tactic VP entered.`);
        }
      }
    }

    if (status === "confirmed") {
      if (seat.factionId === null && !context.allowMissingScores) {
        errors.push(`Choose a faction for ${who}.`);
      }
      if (input.scoring !== "manual") {
        const complete = seat.rounds.every((r) => roundTotal(r, input.scoring) !== null);
        if (!complete) errors.push(`${who} needs all five rounds, or switch to a manual final score.`);
      } else if (seat.manualScore === null && !context.allowMissingScores) {
        errors.push(`Enter a final score for ${who}.`);
      }
    }
  });

  const known = new Set(context.existingScreenshots ?? []);
  if (input.screenshots.some((s) => !known.has(s.url) && !isBlobScreenshotUrl(s.url))) {
    errors.push("A screenshot link is not from this site's image store.");
  }
  return errors;
}

const int = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new Error("Invalid number");
  return value;
};
const str = (value: unknown, max: number): string => {
  if (typeof value !== "string" || value.length > max) throw new Error("Invalid text");
  return value;
};

/** Rebuilds untrusted JSON into a GameInput, keeping only known fields. */
export function parseGameInput(raw: unknown): GameInput {
  const g = raw as Record<string, unknown>;
  if (!g || typeof g !== "object" || !Array.isArray(g.seats) || g.seats.length !== 2) {
    throw new Error("Invalid game");
  }
  if (g.mode !== "standard" && g.mode !== "spearhead") throw new Error("Invalid mode");
  if (g.scoring !== "split" && g.scoring !== "totals" && g.scoring !== "manual") {
    throw new Error("Invalid scoring");
  }
  const seat = (value: unknown): SeatInput => {
    const s = value as Record<string, unknown>;
    if (!s || typeof s !== "object" || !Array.isArray(s.rounds) || s.rounds.length !== 5) {
      throw new Error("Invalid seat");
    }
    if (s.listMode !== "none" && s.listMode !== "keep" && s.listMode !== "text") {
      throw new Error("Invalid list mode");
    }
    if (!Array.isArray(s.tacticsScored) || s.tacticsScored.length > 25) {
      throw new Error("Invalid tactics");
    }
    if (!Array.isArray(s.tacticCardIds) || s.tacticCardIds.length > 10) {
      throw new Error("Invalid tactic cards");
    }
    const tacticCardIds = s.tacticCardIds.map((id: unknown) => {
      const value = int(id);
      if (value === null) throw new Error("Invalid tactic card");
      return value;
    });
    return {
      playerId: int(s.playerId),
      factionId: int(s.factionId),
      listMode: s.listMode,
      listId: int(s.listId),
      listText: str(s.listText ?? "", 20_000),
      tacticCardIds,
      pointsOverride: s.pointsOverride === true,
      rounds: s.rounds.map((r: Record<string, unknown>) => ({
        objectives: int(r?.objectives),
        tactics: int(r?.tactics),
        total: int(r?.total),
      })),
      tacticsScored: s.tacticsScored.map((t: Record<string, unknown>) => {
        const round = int(t?.round);
        if (round === null || round < 1 || round > 5) throw new Error("Invalid tactic round");
        return { tactic: str(t?.tactic, 200).trim(), round };
      }),
      manualScore: int(s.manualScore),
    };
  };
  const shots = Array.isArray(g.screenshots) ? g.screenshots : [];
  if (shots.length > 12) throw new Error("Too many screenshots");
  const handbook = g.handbookYear;
  return {
    draftId: str(g.draftId, 64),
    playedOn: str(g.playedOn, 10),
    mode: g.mode,
    pointsLevel: int(g.pointsLevel),
    handbookYear: handbook === null || handbook === "" ? null : str(handbook, 16),
    battleplanId: int(g.battleplanId),
    firstPlayerId: int(g.firstPlayerId),
    scoring: g.scoring,
    seats: [seat(g.seats[0]), seat(g.seats[1])],
    screenshots: shots.map((value: Record<string, unknown>) => {
      if (value?.kind !== "plan" && value?.kind !== "score") throw new Error("Invalid screenshot");
      return { kind: value.kind, url: str(value.url, 1000) };
    }),
    notes: str(g.notes ?? "", 5000),
  };
}
