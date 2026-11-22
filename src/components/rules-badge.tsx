import { useId } from "react";
import { formatDate } from "@/lib/format";
import type { SeatView } from "@/lib/games";

type Props = Pick<
  SeatView,
  "faction" | "release" | "rulesSource" | "rulesSourceBasis"
>;

function tooltipText({ faction, release }: Props): string {
  const name = faction ?? "This faction";
  if (!release) return `${name} has no battletome release date recorded.`;
  const note = release.notes ? ` (${release.notes})` : "";
  return `${name} battletome released ${formatDate(release.date)}${note}.`;
}

const styles = {
  index: "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100",
  battletome: "bg-sky-100 text-sky-900 dark:bg-sky-900/50 dark:text-sky-100",
  unknown: "bg-black/5 text-foreground dark:bg-white/10",
};

const labels = { index: "Index", battletome: "Battletome", unknown: "Rules unknown" };

export function RulesBadge(props: Props) {
  const tooltipId = useId();
  const kind = props.rulesSource ?? "unknown";

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="group relative inline-block">
        {/* Focusable so the tooltip also works on touch screens. */}
        <span
          tabIndex={0}
          aria-describedby={tooltipId}
          className={`inline-block cursor-help rounded-full px-2 py-0.5 text-xs font-semibold ${styles[kind]}`}
        >
          {labels[kind]}
        </span>
        <span
          id={tooltipId}
          role="tooltip"
          className="absolute top-full left-0 z-20 mt-1 hidden w-56 rounded-md max-sm:fixed max-sm:inset-x-4 max-sm:top-auto max-sm:bottom-4 max-sm:w-auto bg-neutral-900 px-2.5 py-1.5 text-xs font-normal text-white shadow-lg group-focus-within:block group-hover:block"
        >
          {tooltipText(props)}
        </span>
      </span>
      {props.rulesSourceBasis === "manual" && (
        <span className="text-xs text-foreground/70">✓ confirmed</span>
      )}
    </span>
  );
}
