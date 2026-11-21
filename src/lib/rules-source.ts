import { resolveFaction } from "../import/normalise";

export type RulesSource = "index" | "battletome";
export type RulesSourceBasis = "date_comparison" | "manual";

export interface FactionRelease {
  faction: string;
  battletomeRelease: string;
}

/**
 * The default rules source for a faction on a game date (both ISO dates). On
 * or after the battletome release is "battletome", before it is "index". An
 * unknown faction returns null and logs a warning.
 */
export function defaultRulesSource(
  gameDate: string,
  faction: string,
  releases: FactionRelease[],
  warn: (message: string) => void = console.warn,
): RulesSource | null {
  const canonical = resolveFaction(faction);
  const matching = releases.filter((r) => r.faction === canonical);
  if (matching.length === 0) {
    warn(`No battletome release date for faction "${faction}"`);
    return null;
  }
  return matching.some((r) => gameDate >= r.battletomeRelease)
    ? "battletome"
    : "index";
}
