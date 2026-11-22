import type { Metadata } from "next";
import { PlanRoller } from "@/components/fun/plan-roller";
import { withDb } from "@/db";
import * as schema from "@/db/schema";
import { yearPlanStatus } from "@/lib/fun/plan-roller";
import { fetchGames } from "@/lib/games";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Plan roller" };

export default async function PlanRollerPage() {
  const [plans, games] = await withDb((db) =>
    Promise.all([db.select().from(schema.battleplans), fetchGames(db)]),
  );
  const years = [...new Set(plans.map((plan) => plan.handbookYear))]
    .sort()
    .map((year) =>
      yearPlanStatus(
        year,
        plans.filter((plan) => plan.handbookYear === year).map((plan) => plan.name),
        games,
      ),
    );

  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-bold">Plan roller</h1>
      <PlanRoller years={years} />
    </main>
  );
}
