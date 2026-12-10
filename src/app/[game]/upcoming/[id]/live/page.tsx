import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LiveTable } from "@/components/live/live-table";
import { LeagueCodeForm } from "@/components/planned/controls";
import { UnitDataAttribution } from "@/components/units/unit-data-attribution";
import { withDb } from "@/db";
import { loadLiveTable } from "@/lib/ask/context";
import { factionColour } from "@/lib/design/factions";
import { formatDate } from "@/lib/format";
import { requireAos } from "@/lib/game-route";
import { canChange, leagueAccess } from "@/lib/league-access";
import { fetchPlannedGame } from "@/lib/planned/store";
import { gameTrackers } from "@/lib/planned/trackers";
import { fetchCardViews } from "@/lib/reference/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "In-game mode", robots: { index: false } };

export default async function LiveGamePage({
  params,
  searchParams,
}: {
  params: Promise<{ game: string; id: string }>;
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  await requireAos(params);
  const { id: rawId } = await params;
  if (!/^\d{1,9}$/.test(rawId)) notFound();
  const id = Number(rawId);
  const pagePath = `/aos/upcoming/${id}`;

  const [live, access] = await Promise.all([loadLiveTable(id), leagueAccess()]);
  if (!live) {
    const exists = await withDb((db) => fetchPlannedGame(db, id));
    if (!exists) notFound();
    return (
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <h1 className="page-title">In-game mode</h1>
        <p className="plate p-card" data-testid="live-waiting">
          In-game mode opens once both lists are locked.{" "}
          <Link href={pagePath} className="underline underline-offset-2">
            Back to the game
          </Link>
        </p>
      </main>
    );
  }

  const { view, seats, table, unitIndex } = live;
  const cardViews = await withDb((db) => fetchCardViews(db, seats.flatMap((seat) => seat.cardIds)));
  const asOf = unitIndex.version ? formatDate(unitIndex.version.commitDate.slice(0, 10)) : "";
  const title = seats.every((seat) => seat.player) ? `${seats[0].player} v ${seats[1].player}` : "In-game mode";
  const canAsk = canChange(access);
  const summary = [formatDate(view.scheduledOn), `${view.pointsLevel} points`, view.battleplan ?? "Battleplan not chosen yet"].join(" · ");

  return (
    <LiveTable
      plannedId={id}
      exitHref={pagePath}
      initialView={(await searchParams).view === "units" ? "units" : "scores"}
      initialProgress={view.progress!}
      status={view.status}
      trackers={gameTrackers(view.handbookYear)}
      title={title}
      summary={summary}
      canAsk={canAsk}
      asOf={asOf}
      units={table.units}
      actions={
        view.status === "confirmed" ? (
          <Link
            href={`${pagePath}/score`}
            className="hidden min-h-12 items-center rounded-control bg-ember px-3 text-sm font-semibold text-on-ember sm:flex"
          >
            Submit scores
          </Link>
        ) : null
      }
      notice={!canAsk && access !== "unset" ? <LeagueCodeForm reason="to ask about units by voice" /> : null}
      footer={
        <div className="space-y-3">
          <p className="text-sm text-muted">
            Answers come only from the unit data for each warscroll. Army rules such as battle traits, enhancements and
            spells aren&apos;t included.
          </p>
          <UnitDataAttribution index={unitIndex} />
        </div>
      }
      seats={seats.map((seat) => ({
        seat: seat.seat,
        playerId: view.seats.find((s) => s.seat === seat.seat)?.playerId ?? null,
        player: seat.player,
        faction: seat.faction,
        colour: factionColour(seat.faction),
        cards: seat.cardIds.flatMap((cardId) => cardViews.get(cardId) ?? []),
      }))}
    />
  );
}
