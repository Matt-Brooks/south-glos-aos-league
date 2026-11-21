import { formatDate } from "@/lib/format";
import type { GameView } from "@/lib/games";

function battleplanText(game: GameView): string | null {
  if (game.mode === "spearhead") return null;
  const confidence = game.battleplanMatchConfidence ?? "None";
  if (!game.battleplan) return `Battleplan unknown · ${confidence} confidence`;
  const prefix = confidence === "High" ? "" : "Possibly: ";
  return `${prefix}${game.battleplan} · ${confidence} confidence`;
}

export function gameTitle(game: GameView): string {
  return game.gameNumber === null ? "Spearhead" : `Game ${game.gameNumber}`;
}

export function GameHeading({ game }: { game: GameView }) {
  const plan = battleplanText(game);
  const isTie =
    game.seats.length > 0 &&
    game.seats.every((seat) => !seat.isWinner);

  return (
    <div>
      <p className="font-semibold">
        {gameTitle(game)}
        {game.pointsLevel ? ` · ${game.pointsLevel} points` : ""}
        {isTie ? " · Tie" : ""}
      </p>
      <p className="text-sm text-foreground/70">{formatDate(game.playedOn)}</p>
      {plan && <p className="text-sm text-foreground/70">{plan}</p>}
    </div>
  );
}
