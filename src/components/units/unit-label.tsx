import { UnitHoverCard } from "@/components/units/unit-hover-card";
import { unitCardProps, type UnitListContext } from "@/lib/unit-data/card-props";
import type { UnitIndex } from "@/lib/unit-data/matching";

/** A unit name with a hover card. An unmatched name is plain text. */
export function UnitLabel({
  name,
  index,
  ...context
}: UnitListContext & { name: string; index: UnitIndex }) {
  const card = unitCardProps(index, name, context);
  return card ? <UnitHoverCard name={name} card={card} /> : <>{name}</>;
}
