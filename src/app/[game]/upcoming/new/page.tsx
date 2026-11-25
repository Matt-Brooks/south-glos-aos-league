import type { Metadata } from "next";
import Link from "next/link";
import { LeagueCodeForm } from "@/components/planned/controls";
import { NewPlannedGameForm } from "@/components/planned/new-game-form";
import { withDb } from "@/db";
import { requireAos, type GameParams } from "@/lib/game-route";
import { canChange, leagueAccess } from "@/lib/league-access";
import { fetchActivePlannedId, fetchPlannerPlayers } from "@/lib/planned/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Plan a game", robots: { index: false } };

export default async function NewPlannedGamePage({ params }: { params: GameParams }) {
  await requireAos(params);
  const [access, activeId] = await Promise.all([leagueAccess(), withDb((db) => fetchActivePlannedId(db))]);
  const players = canChange(access) && activeId === null ? await withDb((db) => fetchPlannerPlayers(db)) : [];
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-6">
      <h1 className="page-title">Plan a game</h1>
      {activeId !== null ? (
        <div className="plate space-y-2 p-card text-sm" data-testid="already-planned">
          <p>A game is already planned. Play or cancel it before planning another.</p>
          <Link href={`/aos/upcoming/${activeId}`} className="font-semibold underline underline-offset-2">
            Go to the planned game
          </Link>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted">
            Pick a date, points and, if you know them, the players. Each player then locks their list on the game&apos;s
            page, and both lists are revealed together once they&apos;re in.
          </p>
          {access === "unset" ? (
            <p className="plate p-card text-sm">Ask an admin to set the league code first.</p>
          ) : canChange(access) ? (
            <NewPlannedGameForm players={players} />
          ) : (
            <LeagueCodeForm reason="to plan a game" />
          )}
        </>
      )}
    </main>
  );
}
