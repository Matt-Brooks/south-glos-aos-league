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
import { fetchGames } from "@/lib/games";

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
    <ul className="divide-y divide-black/10 dark:divide-white/15">
      {section.gaps.map((gap, index) => (
        <li key={`${gap.gameId}-${index}`} className="space-y-1 py-2 text-sm">
          <p>
            <Link
              href={gamePath(game, `/games/${gap.gameId}`)}
              className="font-semibold underline underline-offset-2"
            >
              {gap.gameLabel}
            </Link>{" "}
            <span className="text-foreground/70">{formatDate(gap.playedOn)}</span>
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
            <p className="text-xs text-foreground/70">{gap.note}</p>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <section
      data-testid={`${idPrefix}-${section.kind}`}
      className="rounded-lg border border-black/10 p-4 dark:border-white/15"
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
            <p className="mt-1 text-sm text-foreground/70">None.</p>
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
  const [games, sources] = await withDb((db) =>
    Promise.all([
      fetchGames(db, game),
      db
        .select({ id: schema.games.id, source: schema.games.source })
        .from(schema.games)
        .where(eq(schema.games.mode, modeOf(game))),
    ]),
  );
  const sections = buildAttention(game, games);
  const total = sections.reduce((sum, s) => sum + s.gaps.length, 0);
  const imported = new Set(sources.filter((g) => g.source !== ADMIN_SOURCE).map((g) => g.id));
  const { review, accepted } = partitionGaps(sections, (gameId) => imported.has(gameId));
  const acceptedTotal = accepted.reduce((sum, s) => sum + s.gaps.length, 0);

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <div>
        <h1 className="text-2xl font-bold">Needs attention</h1>
        <AdminView show />
        <p className="text-sm text-foreground/70" data-testid="gap-count">
          {total} gaps across {games.length} games
        </p>
      </div>
      <section className="space-y-2" data-testid="gaps-to-review">
        <h2 className="text-lg font-semibold">To review</h2>
        {review.length === 0 ? (
          <p className="text-sm text-foreground/70">Nothing needs attention.</p>
        ) : (
          review.map((section) => (
            <Section key={section.kind} game={game} section={section} idPrefix="review" />
          ))
        )}
      </section>
      <section className="space-y-2" data-testid="gaps-accepted">
        <h2 className="text-lg font-semibold">Accepted as unknown</h2>
        <p className="text-sm text-foreground/70">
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
