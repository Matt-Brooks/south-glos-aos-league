import { AdminView } from "@/components/admin-view";
import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/session";
import { routeGame, type GameParams } from "@/lib/game-route";
import { gamePath, modeOf, type LeagueGame } from "@/lib/game-scope";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { ConfidenceBadge } from "@/components/confidence-badge";
import { withDb } from "@/db";
import * as schema from "@/db/schema";
import { ADMIN_SOURCE } from "@/lib/admin/game-store";
import { buildAttention, partitionGaps, type GapSection } from "@/lib/attention";
import { formatDate } from "@/lib/format";
import { fetchAllRounds, fetchAllTacticsScored, fetchGames } from "@/lib/games";
import { getCsrfToken } from "@/lib/admin/guard";
import { fetchUncheckedPlannedGames } from "@/lib/planned/store";
import { markPlannedCheckedAction } from "@/app/admin/actions";
import { CsrfField } from "@/components/admin/admin-nav";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Needs attention", robots: { index: false } };

function Section({
  game,
  section,
  idPrefix,
}: {
  game: LeagueGame;
  section: GapSection;
  idPrefix: string;
}) {
  const isSpearhead = section.kind.startsWith("spearhead");
  const list = (
    <ul className="divide-y divide-line">
      {section.gaps.map((gap, index) => (
        <li key={`${gap.gameId}-${index}`} className="space-y-1 py-2 text-sm">
          <p>
            <Link
              href={gamePath(game, `/games/${gap.gameId}`)}
              className="font-semibold underline underline-offset-2"
            >
              {gap.gameLabel}
            </Link>{" "}
            <span className="text-muted">{formatDate(gap.playedOn)}</span>
          </p>
          <div className="break-words">
            {gap.subject}{" "}
            {gap.confidence && (
              <ConfidenceBadge
                confidence={gap.confidence}
                note={gap.note}
                label={gap.subject}
              />
            )}
          </div>
          {!gap.confidence && gap.note && (
            <p className="text-xs text-muted">{gap.note}</p>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <section
      data-testid={`${idPrefix}-${section.kind}`}
      className="plate p-4"
    >
      {isSpearhead ? (
        <details>
          <summary className="cursor-pointer font-semibold">
            {section.title} (n={section.gaps.length})
          </summary>
          {section.gaps.length > 0 && <div className="mt-2">{list}</div>}
        </details>
      ) : (
        <>
          <h2 className="font-semibold">
            {section.title} (n={section.gaps.length})
          </h2>
          {section.gaps.length > 0 ? (
            <div className="mt-2">{list}</div>
          ) : (
            <p className="mt-1 text-sm text-muted">None.</p>
          )}
        </>
      )}
    </section>
  );
}

export default async function NeedsAttentionPage({ params }: { params: GameParams }) {
  // Checked before any data is fetched, so the public gets a real 404.
  if (!(await isAdmin())) notFound();
  const game = await routeGame(params);
  const [games, sources, plannedToCheck, csrf, rounds, tacticsScored] = await withDb((db) =>
    Promise.all([
      fetchGames(db, game),
      db
        .select({ id: schema.games.id, source: schema.games.source })
        .from(schema.games)
        .where(eq(schema.games.mode, modeOf(game))),
      game === "aos" ? fetchUncheckedPlannedGames(db) : Promise.resolve([]),
      getCsrfToken(),
      fetchAllRounds(db, game),
      fetchAllTacticsScored(db, game),
    ]),
  );
  const sections = buildAttention(game, games, { rounds, tacticsScored });

  const total = sections.reduce((sum, s) => sum + s.gaps.length, 0);
  const imported = new Set(sources.filter((g) => g.source !== ADMIN_SOURCE).map((g) => g.id));
  const { review, accepted } = partitionGaps(sections, (gameId) => imported.has(gameId));
  const acceptedTotal = accepted.reduce((sum, s) => sum + s.gaps.length, 0);

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <div>
        <h1 className="page-title">Needs attention</h1>
        <AdminView show />
        <p className="text-sm text-muted" data-testid="gap-count">
          {total} gaps across {games.length} games
        </p>
      </div>
      {plannedToCheck.length > 0 && csrf && (
        <section className="plate space-y-2 p-4" data-testid="planned-to-check">
          <h2 className="font-semibold">Recorded from a planned game (n={plannedToCheck.length})</h2>
          <p className="text-xs text-muted">Players entered these scores with the league code. They already count in the stats.</p>
          <ul className="divide-y divide-line">
            {plannedToCheck.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  <Link href={gamePath(game, `/games/${item.id}`)} className="font-semibold underline underline-offset-2">
                    {item.gameNumber === null ? "Game" : `Game ${item.gameNumber}`}
                  </Link>{" "}
                  <span className="text-muted">{formatDate(item.playedOn)}</span>
                </span>
                <form action={markPlannedCheckedAction}>
                  <CsrfField token={csrf} />
                  <input type="hidden" name="gameId" value={item.id} />
                  <button type="submit" className="rounded-control border border-line-strong px-2 py-1 text-xs">Mark checked</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="space-y-2" data-testid="gaps-to-review">
        <h2 className="section-title">To review</h2>
        {review.length === 0 ? (
          <p className="text-sm text-muted">Nothing needs attention.</p>
        ) : (
          review.map((section) => (
            <Section key={section.kind} game={game} section={section} idPrefix="review" />
          ))
        )}
      </section>
      <section className="space-y-2" data-testid="gaps-accepted">
        <h2 className="section-title">Accepted as unknown</h2>
        <p className="text-sm text-muted">
          These {acceptedTotal} gaps in imported games can&apos;t be recovered. They stay marked as
          unknown or uncertain, and are never guessed.
        </p>
        {accepted
          .filter((section) => section.gaps.length > 0)
          .map((section) => (
            <Section key={section.kind} game={game} section={section} idPrefix="gaps" />
          ))}
      </section>
    </main>
  );
}
