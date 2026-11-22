import type { Metadata } from "next";
import Link from "next/link";
import { AdminNav } from "@/components/admin/admin-nav";
import { GAME_LABELS } from "@/lib/game-scope";
import { withDb } from "@/db";
import { requireAdminPage } from "@/lib/admin/guard";
import { AUDIT_PAGE_SIZE, fetchAuditPage } from "@/lib/admin/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Audit log", robots: { index: false } };

function Json({ label, value }: { label: string; value: unknown }) {
  if (value === null || value === undefined) return null;
  return (
    <details className="text-xs">
      <summary className="cursor-pointer py-1 font-medium">{label}</summary>
      <pre tabIndex={0} role="region" aria-label={`${label} values`} className="max-h-72 overflow-auto rounded bg-black/[.05] p-2 dark:bg-white/10">
        {JSON.stringify(value, null, 2)}
      </pre>
    </details>
  );
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireAdminPage();
  const { page: rawPage } = await searchParams;
  const page = rawPage && /^\d{1,6}$/.test(rawPage) ? Math.max(Number(rawPage), 1) : 1;
  const { rows, total } = await withDb((db) => fetchAuditPage(db, page));
  const lastPage = Math.max(Math.ceil(total / AUDIT_PAGE_SIZE), 1);

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-bold">Audit log (n={total})</h1>
      <AdminNav />
      {rows.length === 0 ? (
        <p className="text-sm text-foreground/70">Nothing has been logged yet.</p>
      ) : (
        <ul className="divide-y divide-black/10 dark:divide-white/15">
          {rows.map((entry) => (
            <li key={entry.id} data-testid="audit-entry" className="min-w-0 py-2 text-sm">
              <p className="font-medium break-words">{entry.action.replaceAll("_", " ")} · {entry.entity}</p>
              <p className="text-xs" data-testid="audit-game">Game: {entry.game ? GAME_LABELS[entry.game] : "Not game-specific"}</p>
              <p className="text-xs text-foreground/70">
                {entry.who} · {entry.at.toISOString().slice(0, 16).replace("T", " ")} UTC
              </p>
              <Json label="Before" value={entry.before} />
              <Json label="After" value={entry.after} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-between text-sm">
        {page > 1 ? <Link href={`/admin/audit?page=${page - 1}`} className="underline">Newer</Link> : <span />}
        <span>Page {page} of {lastPage}</span>
        {page < lastPage ? <Link href={`/admin/audit?page=${page + 1}`} className="underline">Older</Link> : <span />}
      </div>
    </main>
  );
}
