/** Who brought a unit to the table first, for the 'First appearance' badge. */
export interface FirstSeenInfo {
  gameId: number;
  gameLabel: string;
  playedOn: string;
  player: string;
  /** Set when this is a new loadout of a unit that had been seen before. */
  newVariantOf: string | null;
}

/** The badge's tooltip text. */
export function firstSeenText(info: FirstSeenInfo): string {
  const base = `First time on the table: ${info.player}, ${info.gameLabel}.`;
  return info.newVariantOf ? `${base} New variant of ${info.newVariantOf}.` : base;
}
