import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminNav } from "@/components/admin/admin-nav";
import { ListEditor } from "@/components/admin/list-editor";
import { withDb } from "@/db";
import { fetchListForEdit } from "@/lib/admin/game-store";
import { requireAdminPage } from "@/lib/admin/guard";
import { fetchReferenceOptions } from "@/lib/reference/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Edit list", robots: { index: false } };

export default async function EditListPage({ params }: { params: Promise<{ id: string }> }) {
  const csrf = await requireAdminPage();
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const [list, reference] = await withDb((db) =>
    Promise.all([fetchListForEdit(db, Number(id)), fetchReferenceOptions(db)]),
  );
  if (!list) notFound();

  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-bold break-words">Edit {list.name}</h1>
      <AdminNav />
      <p className="text-sm text-foreground/70">
        {list.faction} · {list.points} pts.{" "}
        {list.uses.length > 1
          ? `Used in ${list.uses.length} games, and a change here applies to all of them.`
          : `Used in ${list.uses.length} ${list.uses.length === 1 ? "game" : "games"}.`}
      </p>
      <ListEditor
        csrf={csrf}
        listId={list.id}
        initialText={list.text}
        handbookYear={list.handbookYear}
        initialCardIds={list.tacticCardIds}
        reference={reference}
      />
    </main>
  );
}
