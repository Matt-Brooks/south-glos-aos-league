import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { AdminNav } from "@/components/admin/admin-nav";
import { GameWizard } from "@/components/admin/game-wizard";
import { withDb } from "@/db";
import { emptyGameInput } from "@/lib/admin/game-input";
import { requireAdminPage } from "@/lib/admin/guard";
import { fetchWizardOptions } from "@/lib/admin/queries";
import { defaultHandbookYear } from "@/lib/reference/resolve";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Record a game", robots: { index: false } };

export default async function NewGamePage() {
  const csrf = await requireAdminPage();
  const options = await withDb((db) => fetchWizardOptions(db));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-bold">Record a game</h1>
      <AdminNav />
      <GameWizard csrf={csrf} initial={emptyGameInput(randomUUID(), today, defaultHandbookYear(today, options.reference.handbooks))} {...options} />
    </main>
  );
}
