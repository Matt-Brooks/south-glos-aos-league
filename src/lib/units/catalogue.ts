import type { LeagueGame } from "../game-scope";
import { listUses, type SummaryInput } from "../insight-cards/summary";
import type { PointsScope } from "../points-scope";
import type { FirstSeenInfo } from "./types";

export interface UnitRow {
  unitId: number;
  name: string;
  baseName: string | null;
  faction: string;
  isHero: boolean | null;
  /** The first confirmed game it appeared in, whatever the points scope. */
  firstSeen: FirstSeenInfo | null;
  /** Armies that included it. Two entries in one list count once. */
  timesPlayed: number;
  /** Reinforced entries. */
  timesReinforced: number;
  /** Who plays it, most often first. */
  players: { player: string; n: number }[];
}

/** Every unit taken in scope, most played first. */
export function unitCatalogue(
  scope: LeagueGame,
  points: PointsScope,
  input: SummaryInput,
  firstSeenByUnit: Map<number, FirstSeenInfo>,
): UnitRow[] {
  const rows = new Map<number, UnitRow & { playerCounts: Map<string, number> }>();
  for (const use of listUses(scope, points, input)) {
    const seen = new Set<number>();
    for (const unit of use.list.units) {
      if (unit.unitId === null || unit.unitName === null) continue;
      const row =
        rows.get(unit.unitId) ??
        {
          unitId: unit.unitId,
          name: unit.unitName,
          baseName: unit.baseName,
          faction: use.list.faction,
          isHero: unit.isHero,
          firstSeen: firstSeenByUnit.get(unit.unitId) ?? null,
          timesPlayed: 0,
          timesReinforced: 0,
          players: [],
          playerCounts: new Map<string, number>(),
        };
      if (unit.isReinforced) row.timesReinforced++;
      if (!seen.has(unit.unitId)) {
        seen.add(unit.unitId);
        row.timesPlayed++;
        row.playerCounts.set(use.seat.player, (row.playerCounts.get(use.seat.player) ?? 0) + 1);
      }
      rows.set(unit.unitId, row);
    }
  }
  return [...rows.values()]
    .map(({ playerCounts, ...row }) => ({
      ...row,
      players: [...playerCounts.entries()]
        .map(([player, n]) => ({ player, n }))
        .sort((a, b) => b.n - a.n || a.player.localeCompare(b.player)),
    }))
    .sort((a, b) => b.timesPlayed - a.timesPlayed || a.name.localeCompare(b.name));
}

export interface VariantGroup {
  /** The base name, or the unit's own name when it has no loadout. */
  name: string;
  variants: UnitRow[];
}

/** For the optional 'group variants' view. Counts stay per variant. */
export function groupVariants(rows: UnitRow[]): VariantGroup[] {
  const groups = new Map<string, VariantGroup>();
  for (const row of rows) {
    const name = row.baseName ?? row.name;
    const group = groups.get(name) ?? { name, variants: [] };
    group.variants.push(row);
    groups.set(name, group);
  }
  return [...groups.values()];
}
