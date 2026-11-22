import type { Metadata } from "next";
import { AdminNav, CsrfField } from "@/components/admin/admin-nav";
import { withDb } from "@/db";
import { fetchAdminBattleplans } from "@/lib/admin/battleplans";
import { HANDBOOK_YEARS } from "@/lib/admin/game-input";
import { requireAdminPage } from "@/lib/admin/guard";
import { addBattleplansAction, removeBattleplanAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin battleplans", robots: { index: false } };

export default async function AdminBattleplansPage({
  searchParams,
}: {
  searchParams: Promise<{ added?: string; skipped?: string; error?: string }>;
}) {
  const csrf = await requireAdminPage();
  const { added, skipped, error } = await searchParams;
  const plans = await withDb((db) => fetchAdminBattleplans(db));

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-bold">Battleplans (n={plans.length})</h1>
      <AdminNav />
      {added !== undefined && (
        <p role="status" className="rounded bg-black/[.05] px-2 py-1.5 text-sm dark:bg-white/10">
          Added {Number(added) || 0}. Skipped {Number(skipped) || 0} already listed.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error === "used" ? "That plan is used by a game, so it can't be removed." : "Enter at least one valid battleplan name."}
        </p>
      )}
      <form action={addBattleplansAction} className="space-y-3 rounded-lg border border-black/10 p-3 dark:border-white/15">
        <CsrfField token={csrf} />
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Handbook year</span>
          <select name="year" defaultValue={HANDBOOK_YEARS[HANDBOOK_YEARS.length - 1]} className="w-full rounded border border-black/20 bg-background px-2 py-2 text-base dark:border-white/25">
            {HANDBOOK_YEARS.map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Battleplans, one per line</span>
          <textarea name="plans" rows={6} required maxLength={5000} className="w-full rounded border border-black/20 bg-background px-2 py-2 text-base dark:border-white/25" />
        </label>
        <button type="submit" className="min-h-11 rounded bg-foreground px-4 text-sm font-medium text-background">Add battleplans</button>
      </form>

      {HANDBOOK_YEARS.map((year) => {
        const rows = plans.filter((plan) => plan.handbookYear === year);
        return (
          <section key={year} className="space-y-1" data-testid={`admin-plans-${year}`}>
            <h2 className="text-lg font-semibold">{year} (n={rows.length})</h2>
            <ul className="divide-y divide-black/10 text-sm dark:divide-white/15">
              {rows.map((plan) => (
                <li key={plan.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="min-w-0 break-words">
                    {plan.name}
                    <span className="ml-2 text-xs text-foreground/70">{plan.games} {plan.games === 1 ? "game" : "games"}</span>
                  </span>
                  {plan.games === 0 && (
                    <form action={removeBattleplanAction}>
                      <CsrfField token={csrf} />
                      <input type="hidden" name="id" value={plan.id} />
                      <button type="submit" className="min-h-11 rounded border border-black/20 px-3 dark:border-white/25">
                        Remove<span className="sr-only"> {plan.name}</span>
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
