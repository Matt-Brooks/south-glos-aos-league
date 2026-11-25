/**
 * First time on the table. A unit's first appearance is the earliest
 * confirmed game whose list includes it, by the date played. Games on the
 * same date go to the lower game number. Each loadout is its own unit.
 */

export interface DebutGame {
  gameId: number;
  playedOn: string;
  gameNumber: number | null;
}

export interface FirstSeenEntry {
  listUnitId: number;
  listId: number;
  position: number;
  unitId: number;
  baseName: string | null;
}

export interface FirstSeenResult {
  gameId: number;
  /** The base name had already appeared as another loadout. */
  newVariant: boolean;
}

/** Earlier first: date, then game number (unnumbered last), then id. */
export function compareGames(a: DebutGame, b: DebutGame): number {
  return (
    a.playedOn.localeCompare(b.playedOn) ||
    (a.gameNumber ?? Number.MAX_SAFE_INTEGER) - (b.gameNumber ?? Number.MAX_SAFE_INTEGER) ||
    a.gameId - b.gameId
  );
}

/** Each list's first confirmed game. Lists with none are left out. */
export function listDebuts(uses: { listId: number; game: DebutGame }[]): Map<number, DebutGame> {
  const debuts = new Map<number, DebutGame>();
  for (const { listId, game } of uses) {
    const current = debuts.get(listId);
    if (!current || compareGames(game, current) < 0) debuts.set(listId, game);
  }
  return debuts;
}

/**
 * The entries that are a unit's first appearance, keyed by list unit id.
 * When two players bring a unit for the first time in the same game, both
 * entries count. A unit taken twice in one list is marked once, on the first.
 */
export function computeFirstSeen(
  entries: FirstSeenEntry[],
  debuts: Map<number, DebutGame>,
): Map<number, FirstSeenResult> {
  const played = entries
    .filter((entry) => debuts.has(entry.listId))
    .sort(
      (a, b) =>
        compareGames(debuts.get(a.listId)!, debuts.get(b.listId)!) ||
        a.listId - b.listId ||
        a.position - b.position,
    );

  // Each base name's earliest game, so a loadout can say it is a new variant.
  const baseDebut = new Map<string, DebutGame>();
  for (const entry of played) {
    const base = entry.baseName?.toLowerCase();
    if (base && !baseDebut.has(base)) baseDebut.set(base, debuts.get(entry.listId)!);
  }

  const unitDebut = new Map<number, DebutGame>();
  const marked = new Set<string>();
  const result = new Map<number, FirstSeenResult>();
  for (const entry of played) {
    const game = debuts.get(entry.listId)!;
    const first = unitDebut.get(entry.unitId);
    if (first && compareGames(first, game) !== 0) continue;
    if (!first) unitDebut.set(entry.unitId, game);
    // One mark per list, on its first entry for this unit.
    const listKey = `${entry.listId}:${entry.unitId}`;
    if (marked.has(listKey)) continue;
    marked.add(listKey);
    const base = entry.baseName?.toLowerCase();
    result.set(entry.listUnitId, {
      gameId: game.gameId,
      newVariant: !!base && compareGames(baseDebut.get(base)!, game) < 0,
    });
  }
  return result;
}
