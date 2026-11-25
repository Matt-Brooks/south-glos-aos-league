import type { Metadata } from "next";
import { LeagueCodeForm, NewPlannedGameForm } from "@/components/planned/controls";
import { requireAos, type GameParams } from "@/lib/game-route";
import { canChange, leagueAccess } from "@/lib/league-access";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Plan a game", robots: { index: false } };

export default async function NewPlannedGamePage({ params }: { params: GameParams }) {
  await requireAos(params);
  const access = await leagueAccess();
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-6">
      <h1 className="page-title">Plan a game</h1>
      <p className="text-sm text-muted">
        Pick a date and points level. Each player then locks their list on the game&apos;s page, and both lists are
        revealed together once they&apos;re in.
      </p>
      {access === "unset" ? (
        <p className="plate p-card text-sm">Ask an admin to set the league code first.</p>
      ) : canChange(access) ? (
        <NewPlannedGameForm />
      ) : (
        <LeagueCodeForm reason="to plan a game" />
      )}
    </main>
  );
}
