import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import { formatDate } from "@/lib/format";
import type { PlannedSummary } from "@/lib/planned/store";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });

function describe(game: PlannedSummary): string {
  const players = game.players.filter((name): name is string => !!name);
  const who = players.length === 2 ? `${players[0]} v ${players[1]}` : players.length === 1 ? `${players[0]} v ?` : "Players to be decided";
  const when = game.scheduledOn < today() ? `was planned for ${formatDate(game.scheduledOn)}` : formatDate(game.scheduledOn);
  const stage =
    game.status === "confirmed"
      ? "Ready to score"
      : game.lockedCount === 2
        ? "Lists revealed"
        : `${game.lockedCount} of 2 lists locked`;
  return `${who} · ${when} · ${game.pointsLevel} pts · ${stage}`;
}

/** The top of the home page while games are planned. Summaries only, never a list. */
export function UpcomingBanner({ games }: { games: PlannedSummary[] }) {
  return (
    <section aria-label="Upcoming games" data-testid="upcoming-banner" className="space-y-2">
      {games.map((game) => (
        <Link
          key={game.id}
          href={`/aos/upcoming/${game.id}`}
          className="plate plate-hover flex flex-wrap items-center justify-between gap-2 border-l-4 border-l-ember p-card"
        >
          <span className="min-w-0">
            <span className="block text-xs font-semibold tracking-wide text-ember-soft uppercase">Upcoming game</span>
            <span className="block font-display text-heading font-semibold break-words">{describe(game)}</span>
          </span>
          <span className="flex items-center gap-1 text-sm font-medium">
            {game.status === "confirmed" ? "Submit scores" : "Open"} <span aria-hidden="true">→</span>
            <LinkPending />
          </span>
        </Link>
      ))}
    </section>
  );
}
