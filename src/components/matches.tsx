import { ConfidenceBadge } from "@/components/confidence-badge";
import { firstPlayerConfidence } from "@/lib/confidence";
import type { GameView, SeatView } from "@/lib/games";

/** Medium, Low and None matches must never read as established fact. */
const Possibly = () => <span className="italic">Possibly: </span>;

export function ListMatch({ seat }: { seat: SeatView }) {
  if (seat.listMatchConfidence === null) return null;
  const confidence = seat.listMatchConfidence;
  return (
    <div className="text-sm break-words">
      {seat.listName ? (
        <>
          {confidence !== "High" && <Possibly />}
          {seat.listName}{" "}
        </>
      ) : (
        <span className="text-foreground/70">No list matched </span>
      )}
      <ConfidenceBadge
        confidence={confidence}
        note={seat.listMatchNotes}
        label={`${seat.player}'s list`}
      />
    </div>
  );
}

export function PlanMatch({ game }: { game: GameView }) {
  if (game.mode === "spearhead") {
    return <span className="text-sm text-foreground/70">Not applicable</span>;
  }
  const confidence = game.battleplanMatchConfidence ?? "None";
  return (
    <div className="text-sm break-words">
      {game.battleplan ? (
        <>
          {confidence !== "High" && <Possibly />}
          {game.battleplan}{" "}
        </>
      ) : (
        <span className="text-foreground/70">Unknown </span>
      )}
      <ConfidenceBadge
        confidence={confidence}
        note={game.battleplanMatchNotes}
        label="Battleplan"
      />
    </div>
  );
}

export function FirstPlayerMatch({ game }: { game: GameView }) {
  const { confidence, note } = firstPlayerConfidence(
    game.firstPlayer,
    game.firstPlayerSource,
  );
  return (
    <div className="text-sm break-words">
      {game.firstPlayer ? (
        <>
          {confidence !== "High" && <Possibly />}
          {game.firstPlayer}{" "}
        </>
      ) : (
        <span className="text-foreground/70">Unknown </span>
      )}
      <ConfidenceBadge confidence={confidence} note={note} label="First player" />
    </div>
  );
}
