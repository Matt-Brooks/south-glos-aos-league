import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LeagueCodeForm } from "@/components/planned/controls";
import { ScoringForm } from "@/components/planned/scoring-form";
import { withDb } from "@/db";
import { emptyGameInput } from "@/lib/admin/game-input";
import { formatDate } from "@/lib/format";
import { requireAos } from "@/lib/game-route";
import { canChange, leagueAccess } from "@/lib/league-access";
import { fetchPlannedGame } from "@/lib/planned/store";
import { fetchReferenceOptions } from "@/lib/reference/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Submit scores", robots: { index: false } };

export default async function PlannedScoringPage({ params }: { params: Promise<{ game: string; id: string }> }) {
  await requireAos(params);
  const { id: rawId } = await params;
  if (!/^\d{1,9}$/.test(rawId)) notFound();
  const id = Number(rawId);
  const [row, access] = await Promise.all([withDb((db) => fetchPlannedGame(db, id)), leagueAccess()]);
  if (!row) notFound();
  if (row.status === "completed" && row.gameId !== null) redirect(`/aos/games/${row.gameId}`);
  // Scores are only for a confirmed game, whose lists are already revealed.
  if (row.status !== "confirmed") redirect(`/aos/upcoming/${id}`);

  const reference = await withDb((db) => fetchReferenceOptions(db));
  const players = row.seats.map((seat) => ({ id: seat.playerId!, name: seat.player ?? "Player" }));
  const initial = emptyGameInput(row.draftId, row.scheduledOn, row.handbookYear);
  initial.pointsLevel = row.pointsLevel;
  initial.battleplanId = row.battleplanId;
  // Scores saved during the game (in-game mode or Save progress) carry on here.
  initial.scoring = row.scoring;
  initial.firstPlayerId = row.firstPlayerId;
  row.seats.forEach((seat, index) => {
    initial.seats[index] = {
      ...initial.seats[index],
      playerId: seat.playerId,
      factionId: seat.factionId,
      tacticCardIds: [seat.tacticCard1Id, seat.tacticCard2Id].filter((card): card is number => card !== null),
      rounds: seat.rounds,
      tacticsScored: seat.tacticsScored,
    };
  });

  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-6">
      <Link href={`/aos/upcoming/${id}`} className="text-sm underline underline-offset-2">
        Back to the game
      </Link>
      <h1 className="page-title">Submit scores</h1>
      <p className="text-sm text-muted">
        {players.map((p) => p.name).join(" v ")} · {formatDate(row.scheduledOn)} · {row.pointsLevel} points · {row.battleplan}
      </p>
      {canChange(access) ? (
        <ScoringForm plannedId={id} initial={initial} players={players} reference={{ cards: reference.cards }} />
      ) : (
        <LeagueCodeForm reason="to enter scores" />
      )}
    </main>
  );
}
