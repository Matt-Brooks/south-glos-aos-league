import type { Metadata } from "next";
import Link from "next/link";
import { ConfidenceBadge } from "@/components/confidence-badge";
import { withDb } from "@/db";
import { buildAttention, type GapSection } from "@/lib/attention";
import { formatDate } from "@/lib/format";
import { fetchGames } from "@/lib/games";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Needs attention" };

function Section({ section }: { section: GapSection }) {
  const isSpearhead = section.kind.startsWith("spearhead");
  const list = (
    <ul className="divide-y divide-black/10 dark:divide-white/15">
      {section.gaps.map((gap, index) => (
        <li key={`${gap.gameId}-${index}`} className="space-y-1 py-2 text-sm">
          <p>
            <Link
              href={`/games/${gap.gameId}`}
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
      data-testid={`gaps-${section.kind}`}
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
            <p className="mt-1 text-sm text-foreground/70">Nothing to review.</p>
          )}
        </>
      )}
    </section>
  );
}

export default async function NeedsAttentionPage() {
  const games = await withDb((db) => fetchGames(db));
  const sections = buildAttention(games);
  const total = sections.reduce((sum, s) => sum + s.gaps.length, 0);

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <div>
        <h1 className="text-2xl font-bold">Needs attention</h1>
        <p className="text-sm text-foreground/70" data-testid="gap-count">
          {total} gaps across {games.length} games
        </p>
      </div>
      {sections.map((section) => (
        <Section key={section.kind} section={section} />
      ))}
    </main>
  );
}
