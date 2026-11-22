import type { Confidence } from "../import/types";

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
