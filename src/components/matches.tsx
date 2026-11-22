import { ConfidenceBadge } from "@/components/confidence-badge";
import { firstPlayerConfidence, type DataNote } from "@/lib/confidence";
import type { GameView, SeatView } from "@/lib/games";

/** Admins see how sure each match is. */
const Possibly = () => <span className="italic">Possibly: </span>;

/** The public marker for a Low match. Used only on a game's own page. */
function LowFlag({ subject }: { subject: string }) {
  return (
    <span data-testid="unconfirmed-flag" className="ml-1 text-xs whitespace-nowrap text-foreground/70">
      <span aria-hidden="true">⚑ </span>Unconfirmed
      <span className="sr-only">: {subject}. See data notes.</span>
    </span>
  );
}

export function ListMatch({
  seat,
  admin,
  flagLow = false,
}: {
  seat: SeatView;
  admin: boolean;
  flagLow?: boolean;
}) {
  const confidence = seat.listMatchConfidence;
  const name = seat.listName ?? <span className="text-foreground/70">No list recorded</span>;
  if (!admin || confidence === null) {
    return (
      <div className="text-sm break-words">
        {name}
        {flagLow && seat.listName && confidence === "Low" && (
          <LowFlag subject={`${seat.player}'s list`} />
        )}
      </div>
    );
  }
  return (
    <div className="text-sm break-words">
      {seat.listName && confidence !== "High" && <Possibly />}
      {name}{" "}
      <ConfidenceBadge
        confidence={confidence}
        note={seat.listMatchNotes}
        label={`${seat.player}'s list`}
      />
    </div>
  );
}

export function PlanMatch({
  game,
  admin,
  flagLow = false,
}: {
  game: GameView;
  admin: boolean;
  flagLow?: boolean;
}) {
  if (game.mode === "spearhead") {
    return <span className="text-sm text-foreground/70">Not applicable</span>;
  }
  const confidence = game.battleplanMatchConfidence ?? "None";
  const name = game.battleplan ?? <span className="text-foreground/70">Not recorded</span>;
  if (!admin) {
    return (
      <div className="text-sm break-words">
        {name}
        {flagLow && game.battleplan && confidence === "Low" && <LowFlag subject="Battleplan" />}
      </div>
    );
  }
  return (
    <div className="text-sm break-words">
      {game.battleplan && confidence !== "High" && <Possibly />}
      {name}{" "}
      <ConfidenceBadge
        confidence={confidence}
        note={game.battleplanMatchNotes}
        label="Battleplan"
      />
    </div>
  );
}

export function FirstPlayerMatch({ game, admin }: { game: GameView; admin: boolean }) {
  const name = game.firstPlayer ?? <span className="text-foreground/70">Not recorded</span>;
  if (!admin) return <div className="text-sm break-words">{name}</div>;
  const { confidence, note } = firstPlayerConfidence(game.firstPlayer, game.firstPlayerSource);
  return (
    <div className="text-sm break-words">
      {game.firstPlayer && confidence !== "High" && <Possibly />}
      {name}{" "}
      <ConfidenceBadge confidence={confidence} note={note} label="First player" />
    </div>
  );
}

/** What is uncertain about a game. Hidden when nothing is. */
export function DataNotes({ notes }: { notes: DataNote[] }) {
  if (notes.length === 0) return null;
  return (
    <details data-testid="data-notes" className="rounded-lg border border-black/10 p-3 text-sm dark:border-white/15">
      <summary className="cursor-pointer font-medium">Data notes</summary>
      <ul className="mt-2 space-y-1">
        {notes.map((item) => (
          <li key={item.subject} className="break-words">
            <span className="font-medium">{item.subject}: </span>
            {item.note}
          </li>
        ))}
      </ul>
    </details>
  );
}
