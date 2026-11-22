import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArmyCard } from "@/components/army-card";
import { FirstPlayerMatch, PlanMatch } from "@/components/matches";
import { RoundCharts } from "@/components/round-charts";
import { UnitDataAttribution } from "@/components/units/unit-data-attribution";
import { withDb } from "@/db";
import { formatDate } from "@/lib/format";
import { fetchGameDetail, gameTitle, winnerLabel } from "@/lib/games";
import { getCsrfToken } from "@/lib/admin/guard";
import { fetchUnitIndex } from "@/lib/unit-data/queries";
import { overrideRulesSource } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) return { title: "Game" };
  const images = [{ url: `/games/${id}/recap.png`, width: 1200, height: 630 }];
  return {
    title: "Game",
    openGraph: { title: "Game recap", type: "article", images },
    twitter: { card: "summary_large_image", images: images.map((image) => image.url) },
  };
}

/** Only site-relative or https images are rendered. */
const isSafeImagePath = (path: string) =>
  path.startsWith("https://") || (path.startsWith("/") && !path.startsWith("//"));

function HeaderFact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-foreground/70">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

export default async function GamePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const [[detail, unitIndex], csrf] = await Promise.all([
    withDb((db) =>
      Promise.all([fetchGameDetail(db, Number(id)), fetchUnitIndex(db)]),
    ),
    getCsrfToken(),
  ]);
  if (!detail) notFound();
  const { game, armies, rounds, tacticsScored, screenshots, underdogRule, tacticCards } = detail;
  const winner = winnerLabel(game);
  const scores = game.seats
    .map((seat) => `${seat.player} ${seat.score ?? "–"}`)
    .join(" v ");
  const scoredPlayers = [...new Set(tacticsScored.map((t) => t.player))];

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <div className="flex items-center justify-between gap-2">
        <Link href="/games" className="text-sm underline underline-offset-2">
          All games
        </Link>
        <Link
          href={`/share/${game.id}`}
          className="rounded border border-black/20 px-3 py-2 text-sm font-medium dark:border-white/25"
        >
          Share
        </Link>
      </div>

      <header className="space-y-3">
        <h1 className="text-2xl font-bold">{gameTitle(game)}</h1>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <HeaderFact label="Date">
            {formatDate(game.playedOn)}
            {game.recordedOn && (
              <span className="block text-xs text-foreground/70">
                Recorded as {formatDate(game.recordedOn)}
              </span>
            )}
          </HeaderFact>
          <HeaderFact label="Points">
            {game.pointsLevel ?? "Not applicable"}
            {game.handbookYear && (
              <span className="block text-xs text-foreground/70">
                GH {game.handbookYear}
              </span>
            )}
          </HeaderFact>
          <HeaderFact label="Result">
            {winner === "Tie" ? "Tie" : `${winner} won`}
            <span className="block text-xs text-foreground/70">{scores}</span>
          </HeaderFact>
          <HeaderFact label="Battleplan">
            <PlanMatch game={game} />
            {underdogRule && (
              <span className="mt-1 block text-xs break-words text-foreground/70" data-testid="underdog-rule">
                <span className="font-medium">Underdog: </span>
                {underdogRule}
              </span>
            )}
          </HeaderFact>
          <HeaderFact label="First player">
            <FirstPlayerMatch game={game} />
            <span className="block text-xs break-words text-foreground/70">
              Source: {game.firstPlayerSource ?? "not recorded"}
            </span>
          </HeaderFact>
        </dl>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        {game.seats.map((seat) => (
          <ArmyCard
            key={seat.playerId}
            seat={seat}
            army={seat.listId === null ? undefined : armies.get(seat.listId)}
            unitIndex={unitIndex}
            tacticCards={seat.listId === null ? undefined : tacticCards.get(seat.listId)}
          >
            {csrf && seat.listId !== null && (
              <form
                // Remount after a save, as React resets forms to old defaults.
                key={seat.rulesSource ?? "unknown"}
                action={overrideRulesSource}
                className="flex flex-wrap items-end gap-2 border-t border-black/10 pt-3 dark:border-white/15"
              >
                <input type="hidden" name="csrf" value={csrf} />
                <input type="hidden" name="gameId" value={game.id} />
                <input type="hidden" name="playerId" value={seat.playerId} />
                <label className="text-sm">
                  <span className="mb-1 block">Rules source</span>
                  <select
                    name="rulesSource"
                    defaultValue={seat.rulesSource ?? "battletome"}
                    className="rounded border border-black/20 bg-background px-2 py-1.5 dark:border-white/25"
                  >
                    <option value="index">Index</option>
                    <option value="battletome">Battletome</option>
                  </select>
                </label>
                <button
                  type="submit"
                  className="rounded bg-foreground px-3 py-1.5 text-sm font-medium text-background"
                >
                  Save and confirm
                </button>
              </form>
            )}
          </ArmyCard>
        ))}
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Round by round</h2>
        {rounds.length > 0 ? (
          <>
            <RoundCharts players={game.seats.map((s) => s.player)} rows={rounds} />
            {game.roundScoresSource && (
              <p className="text-xs text-foreground/70">
                Source: {game.roundScoresSource}
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-foreground/70">
            {game.mode === "spearhead"
              ? "Spearhead games don't record round scores."
              : "No round scores were recorded for this game."}
          </p>
        )}
      </section>

      {tacticsScored.length > 0 && (
        <section className="space-y-2" data-testid="tactics-scored">
          <h2 className="text-lg font-semibold">Tactics scored</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {scoredPlayers.map((player) => (
              <div key={player}>
                <h3 className="text-sm font-semibold">{player}</h3>
                <ul className="text-sm">
                  {tacticsScored
                    .filter((t) => t.player === player)
                    .map((t) => (
                      <li key={`${t.tactic}-${t.round}`}>
                        Round {t.round}: {t.tactic}
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {screenshots.some((shot) => isSafeImagePath(shot.path)) && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Screenshots</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {screenshots
              .filter((shot) => isSafeImagePath(shot.path))
              .map((shot) => (
                <a
                  key={shot.id}
                  href={shot.path}
                  className="relative block aspect-video overflow-hidden rounded-lg border border-black/10 dark:border-white/15"
                >
                  <Image
                    src={shot.path}
                    alt={`${shot.kind === "plan" ? "Battleplan" : "Score"} screenshot for ${gameTitle(game)}`}
                    fill
                    unoptimized
                    loading="lazy"
                    sizes="(min-width: 640px) 50vw, 100vw"
                    className="object-contain"
                  />
                </a>
              ))}
          </div>
        </section>
      )}

      {(game.notes || game.roundScoresNotes) && (
        <section className="space-y-2" data-testid="game-notes">
          <h2 className="text-lg font-semibold">Notes</h2>
          <div className="space-y-2 text-sm break-words">
            {game.notes && <p>{game.notes}</p>}
            {game.roundScoresNotes && (
              <p>
                <span className="font-medium">Round scores: </span>
                {game.roundScoresNotes}
              </p>
            )}
          </div>
        </section>
      )}

      {game.seats.some((seat) => seat.listId !== null) && (
        <UnitDataAttribution index={unitIndex} />
      )}
    </main>
  );
}
