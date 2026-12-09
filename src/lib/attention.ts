import { forGame, type LeagueGame } from "./game-scope";
import type { Confidence } from "../import/types";
import { firstPlayerConfidence } from "./confidence";
import { gameTitle, type GameView, type RoundRow } from "./games";
import { tacticRuleProblems } from "./tactics/levels";

export type GapKind =
  | "missing_list"
  | "missing_plan"
  | "missing_rounds"
  | "partial_rounds"
  | "uncertain_list"
  | "uncertain_plan"
  | "uncertain_first_player"
  | "score_rules"
  | "spearhead_no_scores"
  | "spearhead_no_faction"
  | "spearhead_no_first_player";

export interface Gap {
  gameId: number;
  gameLabel: string;
  playedOn: string;
  subject: string;
  confidence: Confidence | null;
  note: string | null;
}

export interface GapSection {
  kind: GapKind;
  title: string;
  gaps: Gap[];
}

const SECTIONS: { kind: GapKind; title: string }[] = [
  { kind: "missing_list", title: "Missing lists" },
  { kind: "missing_plan", title: "Missing battleplans" },
  { kind: "missing_rounds", title: "Missing round scores" },
  { kind: "partial_rounds", title: "Round totals only" },
  { kind: "uncertain_list", title: "Medium or lower list matches" },
  { kind: "uncertain_plan", title: "Medium or lower battleplan matches" },
  { kind: "uncertain_first_player", title: "Inferred first players" },
  { kind: "score_rules", title: "Scores that break the scoring rules" },
  { kind: "spearhead_no_scores", title: "Spearhead games without scores" },
  { kind: "spearhead_no_faction", title: "Spearhead players without a faction" },
  { kind: "spearhead_no_first_player", title: "Spearhead games without a first player" },
];

/**
 * Lists every data gap, oldest game first. Spearhead games never have lists,
 * plans or rounds, so those are not gaps for that mode. Rules sources are not
 * listed: they are either date-based or already confirmed.
 */
export interface RecordedScores {
  rounds: Map<number, RoundRow[]>;
  tacticsScored: Map<number, { player: string; tactic: string; round: number }[]>;
}

/**
 * One line per player whose recorded scores break an Age of Sigmar scoring
 * rule (tactic levels, 10 tactic VP a round, 50 objective, 30 tactic, 80 total).
 */
export function scoreRuleGaps(game: GameView, scores: RecordedScores): string[] {
  if (game.mode !== "standard") return [];
  const rounds = scores.rounds.get(game.id) ?? [];
  const tactics = scores.tacticsScored.get(game.id) ?? [];
  return game.seats.flatMap((seat) => {
    const mine = rounds.filter((row) => row.player === seat.player);
    const sheet = {
      rounds: [1, 2, 3, 4, 5].map((round) => {
        const row = mine.find((r) => r.round === round);
        return {
          objectives: row?.objectives ?? null,
          tactics: row?.tactics ?? null,
          total: row?.total ?? null,
        };
      }),
      tacticsScored: tactics.filter((row) => row.player === seat.player),
      final: seat.score,
    };
    return tacticRuleProblems(sheet).map((problem) => `${seat.player}: ${problem}`);
  });
}

export function buildAttention(
  scope: LeagueGame,
  games: GameView[],
  scores: RecordedScores = { rounds: new Map(), tacticsScored: new Map() },
): GapSection[] {
  const found = new Map<GapKind, Gap[]>(SECTIONS.map((s) => [s.kind, []]));
  const ordered = forGame(scope, games).sort(
    (a, b) => a.playedOn.localeCompare(b.playedOn) || a.id - b.id,
  );

  for (const game of ordered) {
    const add = (
      kind: GapKind,
      subject: string,
      confidence: Confidence | null,
      note: string | null,
    ) =>
      found.get(kind)!.push({
        gameId: game.id,
        gameLabel: gameTitle(game),
        playedOn: game.playedOn,
        subject,
        confidence,
        note: note || null,
      });

    if (game.mode === "spearhead") {
      if (game.seats.every((seat) => seat.score === null)) {
        add("spearhead_no_scores", game.seats.map((s) => s.player).join(" v "), null, null);
      }
      for (const seat of game.seats) {
        if (seat.faction === null) add("spearhead_no_faction", seat.player, null, null);
      }
      if (!game.firstPlayer) {
        add("spearhead_no_first_player", game.seats.map((s) => s.player).join(" v "), "None", null);
      }
      continue;
    }

    for (const seat of game.seats) {
      if (seat.listId === null) {
        add("missing_list", seat.player, seat.listMatchConfidence, seat.listMatchNotes);
      } else if (seat.listMatchConfidence !== "High") {
        add(
          "uncertain_list",
          `${seat.player}: ${seat.listName}`,
          seat.listMatchConfidence,
          seat.listMatchNotes,
        );
      }
    }

    if (!game.battleplan) {
      add("missing_plan", "No battleplan", game.battleplanMatchConfidence, game.battleplanMatchNotes);
    } else if (game.battleplanMatchConfidence !== "High") {
      add("uncertain_plan", game.battleplan, game.battleplanMatchConfidence, game.battleplanMatchNotes);
    }

    if (!game.hasRounds) {
      add("missing_rounds", "No round scores", null, null);
    } else if (!game.hasRoundSplit) {
      add("partial_rounds", "No objective and tactic split", null, game.roundScoresNotes);
    }

    const first = firstPlayerConfidence(game.firstPlayer, game.firstPlayerSource);
    if (first.confidence !== "High") {
      add("uncertain_first_player", game.firstPlayer ?? "Unknown", first.confidence, first.note);
    }

    for (const problem of scoreRuleGaps(game, scores)) {
      add("score_rules", problem, null, null);
    }

  }

  return SECTIONS.map((section) => ({
    ...section,
    gaps: found.get(section.kind)!,
  }));
}

/**
 * Gaps in imported games can't be recovered, so they are accepted as unknown.
 * Gaps in games recorded later still need a person to look at them.
 */
export function partitionGaps(
  sections: GapSection[],
  isAccepted: (gameId: number) => boolean,
): { review: GapSection[]; accepted: GapSection[] } {
  const pick = (keep: (gap: Gap) => boolean) =>
    sections.map((section) => ({ ...section, gaps: section.gaps.filter(keep) }));
  return {
    review: pick((gap) => !isAccepted(gap.gameId)).filter((section) => section.gaps.length > 0),
    accepted: pick((gap) => isAccepted(gap.gameId)),
  };
}
