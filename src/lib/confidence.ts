import type { Confidence } from "../import/types";
import type { GameView } from "./games";

export interface DataNote {
  subject: string;
  note: string;
}

/** The short public notes for a game's Low-confidence matches. */
export function lowConfidenceNotes(
  game: Pick<GameView, "battleplan" | "battleplanMatchConfidence" | "seats">,
): DataNote[] {
  const notes: DataNote[] = [];
  if (game.battleplan && game.battleplanMatchConfidence === "Low") {
    notes.push({
      subject: "Battleplan",
      note: `${game.battleplan} may not be the plan used in this game.`,
    });
  }
  for (const seat of game.seats) {
    if (seat.listName && seat.listMatchConfidence === "Low") {
      notes.push({
        subject: `${seat.player}'s list`,
        note: `${seat.listName} may not be the list ${seat.player} played.`,
      });
    }
  }
  return notes;
}

/** Set when an admin records the first player directly after a game. */
export const ADMIN_FIRST_PLAYER_SOURCE = "Recorded in admin";

/**
 * The data has a source for first player rather than a confidence, so this
 * derives one: recorded in BG Stats or admin is High, anything inferred is Medium.
 */
export function firstPlayerConfidence(
  firstPlayer: string | null,
  source: string | null,
): { confidence: Confidence; note: string } {
  if (!firstPlayer) {
    return { confidence: "None", note: "No first player recorded." };
  }
  if (source === "BG Stats") {
    return { confidence: "High", note: "Recorded in BG Stats." };
  }
  if (source === ADMIN_FIRST_PLAYER_SOURCE) {
    return { confidence: "High", note: "Recorded in admin." };
  }
  return { confidence: "Medium", note: source ?? "Source not recorded." };
}
