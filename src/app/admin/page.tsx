import type { Metadata } from "next";
import { AdminNav, CsrfField } from "@/components/admin/admin-nav";
import { RefreshButton } from "@/components/units/refresh-button";
import { UnitChangeLog } from "@/components/units/unit-change-log";
import { withDb } from "@/db";
import { getCsrfToken } from "@/lib/admin/guard";
import { EXPORT_TABLES } from "@/lib/admin/export";
import { fetchGameCounts } from "@/lib/admin/queries";
import { formatDate } from "@/lib/format";
import { fetchUnitAdmin } from "@/lib/unit-data/queries";
import { NO_LICENCE } from "@/lib/unit-data/types";
import {
  confirmAliasAction,
  login,
  logout,
  refreshUnitsAction,
} from "./actions";

export const dynamic = "force-dynamic";
// A refresh downloads and parses the whole source.
export const maxDuration = 300;
export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false },
};

const REFRESH_MESSAGES: Record<string, string> = {
  updated: "Unit data refreshed.",
  current: "Unit data is already at the latest commit.",
  failed: "The refresh failed, so the existing unit data was kept.",
};

async function UnitDataPanel({ message, csrf }: { message?: string; csrf: string }) {
  const { available, latest, review, unitNames } = await withDb((db) => fetchUnitAdmin(db));

  return (
    <section className="space-y-3 border-t border-black/10 pt-4 dark:border-white/15" data-testid="unit-data-admin">
      <h2 className="text-lg font-semibold">Unit data</h2>

      {message && (
        <p role="status" className="rounded bg-black/[.05] px-2 py-1.5 text-sm dark:bg-white/10">
          {message}
        </p>
      )}

      {!available ? (
        <p className="text-sm text-foreground/70">
          The unit tables aren&apos;t set up. Run the database migration first.
        </p>
      ) : (
        <>
          {latest ? (
            <div className="space-y-2">
              <p className="text-sm">
                Commit <span className="font-mono">{latest.commitHash.slice(0, 7)}</span> from{" "}
                {formatDate(latest.commitDate.toISOString().slice(0, 10))}, loaded{" "}
                {formatDate(latest.loadedAt.toISOString().slice(0, 10))}.
              </p>
              <p className="text-xs text-foreground/70">
                Source licence: {latest.licence === NO_LICENCE ? "none stated" : latest.licence}.
              </p>
              <UnitChangeLog summary={latest.changeSummary} />
            </div>
          ) : (
            <p className="text-sm text-foreground/70">No unit data has been loaded yet.</p>
          )}

          <form action={refreshUnitsAction}>
            <CsrfField token={csrf} />
            <RefreshButton />
          </form>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Unit names to review (n={review.length})</h3>
            {review.length === 0 ? (
              <p className="text-sm text-foreground/70">Every list unit has a match.</p>
            ) : (
              <ul className="space-y-3">
                {review.map((alias) => (
                  <li key={alias.id} className="rounded border border-black/10 p-2 text-sm dark:border-white/15">
                    <p className="font-medium">
                      {alias.aliasName}{" "}
                      <span className="font-normal text-foreground/70">
                        {alias.faction} · {alias.status === "stale" ? "no longer matches" : "unmatched"}
                      </span>
                    </p>
                    <form action={confirmAliasAction} className="mt-1 flex flex-wrap gap-2">
                      <CsrfField token={csrf} />
                      <input type="hidden" name="aliasId" value={alias.id} />
                      <label className="min-w-0 flex-1 text-xs">
                        <span className="sr-only">Match {alias.aliasName} to</span>
                        <select
                          name="targetSourceId"
                          defaultValue={alias.closestSourceId ?? ""}
                          required
                          className="w-full rounded border border-black/20 bg-background px-2 py-1.5 dark:border-white/25"
                        >
                          <option value="" disabled>
                            Choose a unit
                          </option>
                          {unitNames.map((unit) => (
                            <option key={unit.sourceId} value={unit.sourceId}>
                              {unit.name} ({unit.faction})
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="submit"
                        className="rounded border border-black/20 px-3 py-1.5 text-sm dark:border-white/25"
                      >
                        Confirm match
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; units?: string }>;
}) {
  const { error, units } = await searchParams;
  const csrf = await getCsrfToken();
  const admin = csrf !== null;
  const counts = csrf ? await withDb((db) => fetchGameCounts(db)) : null;

  return (
    <main className={`mx-auto space-y-4 px-4 py-6 ${admin ? "max-w-2xl" : "max-w-sm"}`}>
      <h1 className="text-2xl font-bold">Admin</h1>
      {admin ? (
        <>
          <AdminNav />
          {counts && (
            <p className="text-sm" data-testid="admin-counts">
              {counts.confirmed} confirmed, {counts.draft} draft and {counts.deleted} deleted games.
            </p>
          )}
          <section className="space-y-2 border-t border-black/10 pt-4 dark:border-white/15">
            <h2 className="text-lg font-semibold">Export</h2>
            <a href="/admin/export/all.json" className="inline-block rounded border border-black/20 px-3 py-2 text-sm dark:border-white/25">
              Download everything (JSON)
            </a>
            <details className="text-sm">
              <summary className="cursor-pointer py-1 font-medium">Download a table (CSV)</summary>
              <ul className="mt-1 grid grid-cols-2 gap-1">
                {Object.keys(EXPORT_TABLES).map((table) => (
                  <li key={table}>
                    <a href={`/admin/export/${table}.csv`} className="break-all underline underline-offset-2">{table}</a>
                  </li>
                ))}
              </ul>
            </details>
          </section>
          <form action={logout}>
            <CsrfField token={csrf!} />
            <button
              type="submit"
              className="rounded border border-black/20 px-3 py-1.5 text-sm dark:border-white/25"
            >
              Sign out
            </button>
          </form>
          <UnitDataPanel csrf={csrf!} message={units ? REFRESH_MESSAGES[units] : undefined} />
        </>
      ) : (
        <form action={login} className="space-y-3">
          {error && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {error === "locked"
                ? "Too many attempts. Try again in 15 minutes."
                : "That password didn't work."}
            </p>
          )}
          <label className="block text-sm">
            <span className="mb-1 block">Password</span>
            <input
              type="password"
              name="password"
              required
              autoComplete="current-password"
              className="w-full rounded border border-black/20 bg-background px-2 py-1.5 dark:border-white/25"
            />
          </label>
          <button
            type="submit"
            className="rounded bg-foreground px-3 py-1.5 text-sm font-medium text-background"
          >
            Sign in
          </button>
        </form>
      )}
    </main>
  );
}
