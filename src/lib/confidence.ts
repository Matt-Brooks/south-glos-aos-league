import type { Confidence } from "../import/types";

/**
 * The data has a source for first player rather than a confidence, so this
 * derives one: recorded in BG Stats is High, anything inferred is Medium.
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
  return { confidence: "Medium", note: source ?? "Source not recorded." };
}
