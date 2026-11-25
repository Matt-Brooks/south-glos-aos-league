import { useId } from "react";
import { Badge } from "@/components/ui/badge";
import { firstSeenText, type FirstSeenInfo } from "@/lib/units/types";

/** Marks the entry where a unit first hit the table, naming the player and game. */
export function FirstAppearanceBadge({ info }: { info: FirstSeenInfo }) {
  const tooltipId = useId();
  return (
    <span className="group relative ml-1.5 inline-block align-middle" data-testid="first-appearance">
      {/* Focusable so the tooltip also works on touch screens. */}
      <span tabIndex={0} aria-describedby={tooltipId} className="inline-block cursor-help">
        <Badge tone="ember">First appearance</Badge>
      </span>
      <span
        id={tooltipId}
        role="tooltip"
        className="absolute top-full left-0 z-20 mt-1 hidden w-56 rounded-md bg-raised-2 px-2.5 py-1.5 text-xs font-normal text-foreground shadow-lift group-focus-within:block group-hover:block max-sm:fixed max-sm:inset-x-4 max-sm:top-auto max-sm:bottom-4 max-sm:w-auto"
      >
        {firstSeenText(info)}
      </span>
    </span>
  );
}
