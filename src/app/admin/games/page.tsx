import type { Metadata } from "next";
import Link from "next/link";
import { AdminNav, CsrfField } from "@/components/admin/admin-nav";
import { withDb } from "@/db";
import { requireAdminPage } from "@/lib/admin/guard";
import { fetchAdminGames, fetchGameCounts, parseAdminFilter, type AdminGameFilter } from "@/lib/admin/queries";
import { formatDate } from "@/lib/format";
import { GAME_LABELS, gameOfMode } from "@/lib/game-scope";
import { setGameDeletedAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin games", robots: { index: false } };

const FILTERS: [AdminGameFilter, string][] = [
  ["all", "All"],
  ["draft", "Drafts"],
  ["confirmed", "Confirmed"],
  ["deleted", "Deleted"],
];

export default async function AdminGamesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; saved?: string }>;
}) {
  const csrf = await requireAdminPage();
  const { status, saved } = await searchParams;
  const filter = parseAdminFilter(status);
  const [rows, counts] = await withDb((db) =>
    Promise.all([fetchAdminGames(db, filter), fetchGameCounts(db)]),
  );

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <h1 className="page-title">Games</h1>
      <AdminNav />
      {saved && <p role="status" className="rounded bg-raised px-2 py-1.5 text-sm">Game saved.</p>}
      <div className="flex flex-wrap gap-2 text-sm" aria-label="Filter by status">
        {FILTERS.map(([value, label]) => (
          <Link
            key={value}
            href={value === "all" ? "/admin/games" : `/admin/games?status=${value}`}
            aria-current={filter === value ? "page" : undefined}
            className={`rounded px-3 py-2 ${filter === value ? "bg-ember text-on-ember" : "border border-line-strong "}`}
          >
            {label} ({counts[value]})
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">No games here.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((game) => {
            const title = game.gameNumber !== null
              ? `Game ${game.gameNumber}`
              : game.mode === "spearhead" ? "Spearhead" : "Unnumbered draft";
            return (
              <li key={game.id} data-testid={`admin-game-${game.id}`} className="space-y-1 py-3 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{title}</span>
                  <span className="rounded border border-ember px-1.5 py-0.5 text-xs font-medium" data-testid="admin-game-label">
                    {GAME_LABELS[gameOfMode(game.mode)]}
                  </span>
                  <span className="text-muted">{formatDate(game.playedOn)}</span>
                  <span className="rounded bg-raised-2 px-1.5 py-0.5 text-xs">
                    {game.deletedAt ? "Deleted" : game.status === "draft" ? "Draft" : "Confirmed"}
                  </span>
                  {game.sourceKey?.startsWith("planned:") && (
                    <span className="rounded border border-brass px-1.5 py-0.5 text-xs" data-testid="admin-planned-badge">Planned</span>
                  )}
                </p>
                <p className="break-words">
                  {game.seats.map((s) => `${s.player} ${s.score ?? "–"}${s.faction ? ` (${s.faction})` : ""}`).join(" v ")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {!game.deletedAt && (
                    <Link href={`/admin/games/${game.id}`} className="rounded-control border border-line-strong px-3 py-2">
                      Edit<span className="sr-only"> {title}</span>
                    </Link>
                  )}
                  <form action={setGameDeletedAction}>
                    <CsrfField token={csrf} />
                    <input type="hidden" name="gameId" value={game.id} />
                    <input type="hidden" name="deleted" value={game.deletedAt ? "false" : "true"} />
                    <button type="submit" className="rounded-control border border-line-strong px-3 py-2">
                      {game.deletedAt ? "Restore" : "Delete"}<span className="sr-only"> {title}</span>
                    </button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
