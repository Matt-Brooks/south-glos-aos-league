import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LiveTable } from "@/components/live/live-table";
import { LeagueCodeForm } from "@/components/planned/controls";
import { TacticCards } from "@/components/tactic-cards";
import { FactionName } from "@/components/ui/badge";
import { UnitDataAttribution } from "@/components/units/unit-data-attribution";
import { withDb } from "@/db";
import { loadLiveTable } from "@/lib/ask/context";
import { factionColour } from "@/lib/design/factions";
import { formatDate } from "@/lib/format";
import { requireAos } from "@/lib/game-route";
import { canChange, leagueAccess } from "@/lib/league-access";
import { fetchPlannedGame } from "@/lib/planned/store";
import { fetchCardViews } from "@/lib/reference/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "In-game mode", robots: { index: false } };

export default async function LiveGamePage({ params }: { params: Promise<{ game: string; id: string }> }) {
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

  return (
    <main className="mx-auto max-w-7xl space-y-4 px-4 py-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">In-game mode</p>
          <h1 className="page-title">{title}</h1>
          <p className="text-sm" data-testid="live-summary">
            {formatDate(view.scheduledOn)} · {view.pointsLevel} points · {view.battleplan ?? "Battleplan not chosen yet"}
          </p>
        </div>
        <div className="flex gap-2 text-sm">
          <Link href={pagePath} className="flex min-h-11 items-center rounded-control border border-line-strong px-3">
            Game page
          </Link>
          {view.status === "confirmed" && (
            <Link
              href={`${pagePath}/score`}
              className="flex min-h-11 items-center rounded-control bg-ember px-3 font-semibold text-on-ember"
            >
              Submit scores
            </Link>
          )}
        </div>
      </div>

      {!canAsk && access !== "unset" && <LeagueCodeForm reason="to ask about units" />}

      <LiveTable
        plannedId={id}
        canAsk={canAsk}
        asOf={asOf}
        units={table.units}
        seats={seats.map((seat) => ({
          seat: seat.seat,
          colour: factionColour(seat.faction),
          header: (
            <div className="space-y-2">
              <div>
                <h2 className="font-display text-heading font-semibold tracking-wide uppercase">{seat.player}</h2>
                <p className="text-sm text-muted">
                  <FactionName faction={seat.faction} />
                  {seat.listName && ` · ${seat.listName}`}
                </p>
              </div>
              <TacticCards cards={seat.cardIds.flatMap((cardId) => cardViews.get(cardId) ?? [])} certain />
            </div>
          ),
        }))}
      />

      <p className="text-xs text-muted">
        Answers come only from the unit data for each warscroll. Army rules such as battle traits, enhancements and
        spells aren&apos;t included.
      </p>
      <UnitDataAttribution index={unitIndex} />
    </main>
  );
}
