import Link from "next/link";
import { formatDate } from "@/lib/format";
import { factionColour } from "@/lib/design/factions";
import { gamePath, type LeagueGame } from "@/lib/game-scope";
import { VICTORY_LABELS, victoryType } from "@/lib/game-filters";
import { FirstAppearanceBadge } from "@/components/units/first-appearance-badge";
import { gameTitle, winnerLabel, type Army, type GameView, type SeatView } from "@/lib/games";
import { Badge, FactionName } from "./badge";

/** Age of Sigmar only: "Major victory" or "Minor victory". Ties show their own badge. */
export function VictoryBadge({ game }: { game: GameView }) {
  const type = victoryType(game);
  if (type !== "major" && type !== "minor") return null;
  return <Badge tone={type === "major" ? "ember" : "steel"}>{VICTORY_LABELS[type]}</Badge>;
}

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
          <VictoryBadge game={game} />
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

/** Keeps cards even: the rest of a list's first appearances are a tap away. */
const DEBUTS_SHOWN = 3;

/** One side of a large result card: the player, their score and the list they brought. */
function ArmySide({ scope, seat, army }: { scope: LeagueGame; seat: SeatView; army: Army | undefined }) {
  const debuts = (army?.regiments ?? []).flatMap((regiment) => regiment.units.filter((unit) => unit.firstSeen));
  return (
    <div className="min-w-0 space-y-1.5 border-l-3 pl-3" style={{ borderLeftColor: factionColour(seat.faction) }}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`font-display text-xl font-semibold tracking-wide uppercase ${seat.isWinner ? "" : "text-muted"}`}>
            {seat.player}
            {seat.isWinner && <span className="ml-2 align-middle text-xs font-semibold tracking-normal text-win normal-case">Won</span>}
          </p>
          <FactionName faction={seat.faction} className="text-sm" />
        </div>
        <span className={`font-display text-stat font-bold tabular-nums ${seat.isWinner ? "text-brass" : ""}`}>
          {seat.score ?? "–"}
        </span>
      </div>
      {seat.listId !== null && seat.listName && (
        <p className="relative z-10 text-sm break-words">
          <Link href={gamePath(scope, `/lists/${seat.listId}`)} className="underline underline-offset-2 hover:text-ember-soft">
            {seat.listName}
          </Link>
          {seat.listPoints !== null && <span className="text-muted"> · {seat.listPoints} pts</span>}
        </p>
      )}
      {debuts.length > 0 && (
        <ul className="relative z-10 space-y-0.5 text-xs" aria-label={`New to the table in ${seat.player}'s list`}>
          {debuts.slice(0, DEBUTS_SHOWN).map((unit) => (
            <li key={unit.id} className="break-words">
              {unit.name}
              <FirstAppearanceBadge info={unit.firstSeen!} />
            </li>
          ))}
          {debuts.length > DEBUTS_SHOWN && seat.listId !== null && (
            <li>
              <Link href={gamePath(scope, `/lists/${seat.listId}`)} className="text-muted underline underline-offset-2 hover:text-ember-soft">
                and {debuts.length - DEBUTS_SHOWN} more first appearances
              </Link>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** A large result card for the home page: both armies, scores, lists and first appearances. */
export function GameDetailCard({
  scope,
  game,
  armies,
}: {
  scope: LeagueGame;
  game: GameView;
  armies: Map<number, Army>;
}) {
  const tied = winnerLabel(game) === "Tie";
  // A plan is only named on the card when its match is reasonably certain.
  const plan =
    game.battleplan && (game.battleplanMatchConfidence === "High" || game.battleplanMatchConfidence === "Medium")
      ? game.battleplan
      : null;
  return (
    <article className="plate plate-hover relative min-w-0 space-y-3 p-card" data-testid={`latest-game-${game.id}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-heading font-semibold tracking-wide uppercase">
          <Link href={gamePath(scope, `/games/${game.id}`)} className="after:absolute after:inset-0 after:rounded-card">
            {gameTitle(game)}
          </Link>
        </h3>
        <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
          {tied && <Badge tone="brass">Tie</Badge>}
          <VictoryBadge game={game} />
          {game.pointsLevel !== null && <span>{game.pointsLevel} points</span>}

          {plan && <span>{plan}</span>}
          <span>{formatDate(game.playedOn)}</span>
        </span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {game.seats.map((seat) => (
          <ArmySide key={seat.playerId} scope={scope} seat={seat} army={seat.listId === null ? undefined : armies.get(seat.listId)} />
        ))}
      </div>
    </article>
  );
}
