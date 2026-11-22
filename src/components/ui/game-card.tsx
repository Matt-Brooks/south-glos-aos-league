import Link from "next/link";
import { formatDate } from "@/lib/format";
import { factionColour } from "@/lib/design/factions";
import { gamePath, type LeagueGame } from "@/lib/game-scope";
import { gameTitle, winnerLabel, type GameView, type SeatView } from "@/lib/games";
import { Badge, FactionName } from "./badge";

function Seat({ seat }: { seat: SeatView }) {
  return (
    <div
      className="flex items-center justify-between gap-3 border-l-3 py-1 pl-2.5"
      style={{ borderLeftColor: factionColour(seat.faction) }}
    >
      <div className="min-w-0">
        <p className={`text-sm ${seat.isWinner ? "font-bold" : "font-medium"}`}>
          {seat.player}
          {seat.isWinner && <span className="ml-1.5 text-xs font-semibold text-win">Won</span>}
        </p>
        <FactionName faction={seat.faction} className="text-xs text-muted" />
      </div>
      <span className={`font-display text-2xl font-bold tabular-nums ${seat.isWinner ? "text-brass" : ""}`}>
        {seat.score ?? "–"}
      </span>
    </div>
  );
}

/** A compact result card that links to the game. */
export function GameCard({ scope, game }: { scope: LeagueGame; game: GameView }) {
  const tied = winnerLabel(game) === "Tie";
  return (
    <article className="plate plate-hover relative min-w-0 space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg font-semibold tracking-wide uppercase">
          <Link href={gamePath(scope, `/games/${game.id}`)} className="after:absolute after:inset-0 after:rounded-card">
            {gameTitle(game)}
          </Link>
        </h3>
        <span className="flex items-center gap-2 text-xs text-muted">
          {tied && <Badge tone="brass">Tie</Badge>}
          {formatDate(game.playedOn)}
        </span>
      </div>
      <div className="space-y-1">
        {game.seats.map((seat) => (
          <Seat key={seat.playerId} seat={seat} />
        ))}
      </div>
    </article>
  );
}
