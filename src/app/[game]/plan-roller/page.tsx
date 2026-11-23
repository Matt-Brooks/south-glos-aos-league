import { requireAos, type GameParams } from "@/lib/game-route";
import { AdminView } from "@/components/admin-view";
import { isAdmin } from "@/lib/session";
import type { Metadata } from "next";
import { PlanRoller } from "@/components/fun/plan-roller";
import { withDb } from "@/db";
import * as schema from "@/db/schema";
import { yearPlanStatus } from "@/lib/fun/plan-roller";
import { fetchGames } from "@/lib/games";
import { PLANNING_POINTS_SCOPE } from "@/lib/points-scope";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Plan roller" };

export default async function PlanRollerPage({ params }: { params: GameParams }) {
  const game = await requireAos(params);
  const admin = await isAdmin();
  const [plans, games] = await withDb((db) =>
    Promise.all([db.select().from(schema.battleplans), fetchGames(db, game)]),
  );
  const years = [...new Set(plans.map((plan) => plan.handbookYear))]
    .sort()
    .map((year) => {
      const status = yearPlanStatus(
        game,
        PLANNING_POINTS_SCOPE,
        year,
        plans.filter((plan) => plan.handbookYear === year).map((plan) => plan.name),
        games,
      );
      // This goes to a client component, so raw confidence must not be sent to the public.
      return admin
        ? status
        : { ...status, plans: status.plans.map((plan) => ({ ...plan, possibleConfidence: null })) };
    });

  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-6">
      <h1 className="page-title">Plan roller</h1>
      <AdminView show={admin} />
      <PlanRoller years={years} />
    </main>
  );
}
