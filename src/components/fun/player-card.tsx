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
    <section data-testid="player-card" className="space-y-3 rounded-xl border-2 border-foreground p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">{player}</h2>
        {rating !== null && <p className="text-sm">Rating <span className="font-bold tabular-nums">{Math.round(rating)}</span></p>}
      </div>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-xs text-foreground/70">Record</dt>
          <dd className="font-semibold tabular-nums">{overall.wins}-{overall.losses}-{overall.ties}</dd>
        </div>
        <div>
          <dt className="text-xs text-foreground/70">Win rate</dt>
          <dd className="font-semibold">{formatPercent(overall.winRate)}</dd>
          <dd><SampleSize n={overall.n} compact /></dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-foreground/70">Most played</dt>
          <dd className="font-semibold break-words">{topFaction?.name ?? "None"}</dd>
          {topFaction && <dd><SampleSize n={topFaction.n} compact /></dd>}
        </div>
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
            className={`rounded-lg border p-3 ${isHolder ? "border-foreground" : "border-black/10 dark:border-white/15"}`}
          >
            <summary className="min-h-6 cursor-pointer">
              <span className="font-semibold">{award.title}</span>
              {isHolder && <span className="ml-2 rounded bg-foreground px-1.5 py-0.5 text-xs font-medium text-background">Yours</span>}
              <span className="block text-sm text-foreground/70">
                {award.holders.length === 0
                  ? "Nobody qualifies yet"
                  : `${award.holders.map((h) => h.player).join(", ")}: ${award.holders[0].label}`}
              </span>
            </summary>
            <div className="mt-2 space-y-1 border-t border-black/10 pt-2 text-sm dark:border-white/15">
              <p>{award.rule}</p>
              {award.holders.map((holder) => (
                <p key={holder.player} className="flex flex-wrap items-center gap-2 text-xs text-foreground/70">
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
