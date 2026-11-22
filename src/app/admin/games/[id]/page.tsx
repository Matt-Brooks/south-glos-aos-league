import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminNav } from "@/components/admin/admin-nav";
import { GameWizard, type KeptList } from "@/components/admin/game-wizard";
import { withDb } from "@/db";
import { fetchGameInput } from "@/lib/admin/game-store";
import { requireAdminPage } from "@/lib/admin/guard";
import { fetchWizardOptions } from "@/lib/admin/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Edit game", robots: { index: false } };

export default async function EditGamePage({ params }: { params: Promise<{ id: string }> }) {
  const csrf = await requireAdminPage();
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const gameId = Number(id);
  const [loaded, options] = await withDb((db) =>
    Promise.all([fetchGameInput(db, gameId), fetchWizardOptions(db)]),
  );
  if (!loaded) notFound();
  if (loaded.deleted) redirect("/admin/games?status=deleted");

  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-bold">
        Edit {loaded.gameNumber !== null ? `Game ${loaded.gameNumber}` : loaded.input.mode === "spearhead" ? "Spearhead game" : "draft"}
      </h1>
      <AdminNav />
      <GameWizard
        csrf={csrf}
        gameId={gameId}
        initial={loaded.input}
        initialStatus={loaded.status}
        keptLists={loaded.keptLists as Record<number, KeptList>}
        battleplanConfidence={loaded.battleplanConfidence}
        allowMissingScores={loaded.input.seats.some((seat) => seat.manualScore === null || seat.factionId === null)}
        {...options}
      />
    </main>
  );
}
