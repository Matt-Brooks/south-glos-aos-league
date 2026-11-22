import type { Metadata } from "next";
import Link from "next/link";
import { AdminNav } from "@/components/admin/admin-nav";
import { withDb } from "@/db";
import { requireAdminPage } from "@/lib/admin/guard";
import { fetchAdminLists } from "@/lib/admin/queries";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin lists", robots: { index: false } };

export default async function AdminListsPage() {
  await requireAdminPage();
  const rows = await withDb((db) => fetchAdminLists(db));

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-bold">Lists (n={rows.length})</h1>
      <AdminNav />
      <ul className="divide-y divide-black/10 dark:divide-white/15">
        {rows.map((list) => (
          <li key={list.id} className="py-2 text-sm">
            <Link href={`/admin/lists/${list.id}`} className="font-medium break-words underline underline-offset-2">
              {list.name}
            </Link>
            <p className="text-xs text-foreground/70">
              {list.faction} · {list.points} pts · {list.games} {list.games === 1 ? "game" : "games"}
              {list.postedAt ? ` · ${formatDate(list.postedAt.slice(0, 10))}` : ""}
            </p>
          </li>
        ))}
      </ul>
    </main>
  );
}
