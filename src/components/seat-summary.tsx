import { RulesBadge } from "@/components/rules-badge";
import type { SeatView } from "@/lib/games";

/** Medium, Low and None matches must never read as established fact. */
function ListName({ seat }: { seat: SeatView }) {
  const confidence = seat.listMatchConfidence ?? "None";
  if (!seat.listName) {
    return (
      <p className="text-sm text-foreground/70">
        No list matched · {confidence} confidence
      </p>
    );
  }
  return (
    <p className="text-sm break-words">
      {confidence !== "High" && <span className="italic">Possibly: </span>}
      {seat.listName}
      <span className="text-foreground/70"> · {confidence} confidence</span>
    </p>
  );
}

export function SeatSummary({
  seat,
  detailed = false,
}: {
  seat: SeatView;
  detailed?: boolean;
}) {
  const hasListData = seat.listMatchConfidence !== null;

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-semibold">
          {seat.player}
          {seat.isWinner && (
            <span className="ml-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              Won
            </span>
          )}
        </p>
        <p className="font-mono font-semibold">{seat.score ?? "–"}</p>
      </div>
      <p className="text-sm text-foreground/80">
        {seat.faction ?? "Faction not recorded"}
      </p>
      {hasListData && <ListName seat={seat} />}
      {seat.listId !== null && (
        <RulesBadge
          faction={seat.faction}
          release={seat.release}
          rulesSource={seat.rulesSource}
          rulesSourceBasis={seat.rulesSourceBasis}
        />
      )}
      {detailed && seat.listId !== null && (
        <p className="text-sm text-foreground/70">
          {seat.listPoints} points
          {seat.battleFormation ? ` · ${seat.battleFormation}` : ""}
        </p>
      )}
      {detailed && seat.listMatchNotes && (
        <p className="text-sm text-foreground/70">{seat.listMatchNotes}</p>
      )}
    </div>
  );
}
