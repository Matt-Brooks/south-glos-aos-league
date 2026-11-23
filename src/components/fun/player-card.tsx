import Link from "next/link";
import { SampleSize } from "@/components/sample-size";
import { formatPercent } from "@/lib/format";
import { gamePath, type LeagueGame } from "@/lib/game-scope";
import type { AwardResult } from "@/lib/fun/awards";
import type { Tally } from "@/lib/stats/record";

export function PlayerCard({
  player,
  overall,
  rating,
  topFaction,
  awards,
}: {
  player: string;
  overall: Tally;
  rating: number | null;
  topFaction: { name: string; n: number } | null;
  awards: AwardResult[];
}) {
  const earned = awards.filter((award) => award.holders.some((h) => h.player === player));
  return (
    <section data-testid="player-card" className="space-y-3 rounded-xl border-2 border-ember p-4">
      <h2 className="text-xl font-bold">{player}</h2>
      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-muted">Record</dt>
          <dd className="font-semibold tabular-nums">{overall.wins}-{overall.losses}-{overall.ties}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Win rate</dt>
          <dd className="font-semibold">{formatPercent(overall.winRate)}</dd>
          <dd><SampleSize n={overall.n} compact /></dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-muted">Most played</dt>
          <dd className="font-semibold break-words">{topFaction?.name ?? "None"}</dd>
          {topFaction && <dd><SampleSize n={topFaction.n} compact /></dd>}
        </div>
        {/* Elo appears only here, as one small figure for this player. */}
        {rating !== null && (
          <div data-testid="player-rating">
            <dt className="text-xs text-muted">Elo rating</dt>
            <dd className="font-semibold tabular-nums">{Math.round(rating)}</dd>
          </div>
        )}
      </dl>
      <p className="text-sm" data-testid="awards-earned">
        {earned.length === 0
          ? "No awards yet for these filters."
          : `${earned.length} ${earned.length === 1 ? "award" : "awards"}: ${earned.map((a) => a.title).join(", ")}`}
      </p>
    </section>
  );
}

export function AwardsGrid({
  game,
  admin,
  player,
  awards,
}: {
  game: LeagueGame;
  admin: boolean;
  player: string;
  awards: AwardResult[];
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2" data-testid="awards">
      {awards.map((award) => {
        const isHolder = award.holders.some((holder) => holder.player === player);
        return (
          <details
            key={award.id}
            data-testid={`award-${award.id}`}
            className={`rounded-lg border p-3 ${isHolder ? "border-ember" : "border-line "}`}
          >
            <summary className="min-h-6 cursor-pointer">
              <span className="font-semibold">{award.title}</span>
              {isHolder && <span className="ml-2 rounded bg-ember px-1.5 py-0.5 text-xs font-medium text-on-ember">Yours</span>}
              <span className="block text-sm text-muted">
                {award.holders.length === 0
                  ? "Nobody qualifies yet"
                  : `${award.holders.map((h) => h.player).join(", ")}: ${award.holders[0].label}`}
              </span>
            </summary>
            <div className="mt-2 space-y-1 border-t border-line pt-2 text-sm">
              <p>{award.rule}</p>
              {award.holders.map((holder) => (
                <p key={holder.player} className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span>{holder.player}</span>
                  <SampleSize n={holder.n} />
                  {holder.note && <span>{holder.note}</span>}
                  {admin && holder.adminNote && <span>{holder.adminNote}</span>}
                  {holder.gameId !== undefined && (
                    <Link href={gamePath(game, `/games/${holder.gameId}`)} className="underline underline-offset-2">View game</Link>
                  )}
                </p>
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
}
