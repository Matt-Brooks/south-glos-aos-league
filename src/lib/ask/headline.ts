import type { UnitCardData } from "../unit-data/queries";
import { keywordWard } from "./rules";

export interface HeadlineStat {
  label: string;
  value: string;
}

/**
 * The figures an in-game unit card shows at a glance: Move, Health, Save and
 * Control, then Ward when the unit has one. Missing figures show as a dash.
 */
export function headlineStats(card: UnitCardData): HeadlineStat[] {
  const stats: HeadlineStat[] = [
    { label: "Move", value: card.stats.move ?? "–" },
    { label: "Health", value: card.stats.health ?? "–" },
    { label: "Save", value: card.stats.save ?? "–" },
    { label: "Control", value: card.stats.control ?? "–" },
  ];
  const ward = keywordWard(card);
  if (ward) stats.push({ label: "Ward", value: ward });
  return stats;
}
