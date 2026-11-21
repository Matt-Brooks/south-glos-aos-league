import { formatDate } from "../format";
import {
  pointsNote,
  resolveUnit,
  type PointsNote,
  type UnitIndex,
} from "./matching";

export interface UnitCardProps {
  unitId: number;
  asOf: string;
  note: PointsNote | null;
}

export interface UnitListContext {
  faction: string | null;
  armyOfRenown?: string | null;
  listPoints?: number | null;
  isReinforced?: boolean;
  includedPoints?: number;
}

/** What a hover card needs, or null when the name has no safe match. */
export function unitCardProps(
  index: UnitIndex,
  name: string,
  context: UnitListContext,
): UnitCardProps | null {
  if (!index.version) return null;
  const unit = resolveUnit(index, name, context.faction);
  if (!unit) return null;
  return {
    unitId: unit.id,
    asOf: formatDate(index.version.commitDate.slice(0, 10)),
    note: pointsNote(unit, {
      faction: context.faction,
      armyOfRenown: context.armyOfRenown,
      listPoints: context.listPoints ?? null,
      isReinforced: context.isReinforced,
      includedPoints: context.includedPoints,
    }),
  };
}
