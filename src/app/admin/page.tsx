import type { Metadata } from "next";
import { AdminNav, CsrfField } from "@/components/admin/admin-nav";
import { RefreshButton } from "@/components/units/refresh-button";
import { UnitChangeLog } from "@/components/units/unit-change-log";
import { withDb } from "@/db";
import { getCsrfToken } from "@/lib/admin/guard";
import { EXPORT_TABLES } from "@/lib/admin/export";
import { fetchGameCounts } from "@/lib/admin/queries";
import { POINTS_DEFAULT_SWITCH_THRESHOLD } from "@/lib/config";
import {
  FULL_POINTS_LEVEL,
  shouldOfferPointsSwitch,
  type PointsSetting,
} from "@/lib/points-scope";
import { countFullPointsGames, fetchPointsSetting } from "@/lib/site-settings";
import { formatDate } from "@/lib/format";
import { fetchUnitAdmin } from "@/lib/unit-data/queries";
import { countUnitMatches } from "@/lib/units/report";
import { NO_LICENCE } from "@/lib/unit-data/types";
import {
  confirmAliasAction,
  login,
  logout,
  refreshSiteDataAction,
  refreshUnitsAction,
  setPointsDefaultAction,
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

const POINTS_OPTIONS: [PointsSetting, string][] = [
  ["all", "All points levels"],
  ["2000_only", `${FULL_POINTS_LEVEL} points only`],
];

function PointsSwitchBanner({ csrf, fullPointsGames }: { csrf: string; fullPointsGames: number }) {
  return (
    <aside
      role="status"
      data-testid="points-switch-banner"
      className="space-y-2 rounded-card border border-ember/60 bg-ember/15 p-3 text-sm"
    >
      <p className="font-semibold">
        You now have {fullPointsGames} games at {FULL_POINTS_LEVEL} points. Switch the default to{" "}
        {FULL_POINTS_LEVEL} only?
      </p>
      <form action={setPointsDefaultAction}>
        <CsrfField token={csrf} />
        <input type="hidden" name="value" value="2000_only" />
        <button type="submit" className="rounded-control bg-ember px-3 py-1.5 font-medium text-on-ember">
          Switch to {FULL_POINTS_LEVEL} only
        </button>
      </form>
    </aside>
  );
}

function StatsSettingsPanel({
  csrf,
  setting,
  fullPointsGames,
  saved,
}: {
  csrf: string;
  setting: PointsSetting;
  fullPointsGames: number;
  saved: boolean;
}) {
  return (
    <section className="space-y-2 border-t border-line pt-4" data-testid="stats-settings">
      <h2 className="section-title">Stats</h2>
      {saved && (
        <p role="status" className="rounded bg-raised px-2 py-1.5 text-sm">
          Stats default saved.
        </p>
      )}
      <form action={setPointsDefaultAction} className="space-y-2">
        <CsrfField token={csrf} />
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Points levels counted in stats by default</legend>
          {POINTS_OPTIONS.map(([value, label]) => (
            <label key={value} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="radio"
                name="value"
                value={value}
                defaultChecked={setting === value}
                className="size-4 accent-ember"
              />
              {label}
            </label>
          ))}
        </fieldset>
        <p className="text-xs text-muted">
          Viewers can still change this on any stats page. Games pages always show every game.{" "}
          {fullPointsGames} confirmed Age of Sigmar {fullPointsGames === 1 ? "game is" : "games are"} at{" "}
          {FULL_POINTS_LEVEL} points.
        </p>
        <button type="submit" className="rounded-control border border-line-strong px-3 py-1.5 text-sm">
          Save
        </button>
      </form>
    </section>
  );
}

async function UnitDataPanel({ message, csrf }: { message?: string; csrf: string }) {
  const { available, latest, review, unitNames } = await withDb((db) => fetchUnitAdmin(db));

  return (
    <section className="space-y-3 border-t border-line pt-4" data-testid="unit-data-admin">
      <h2 className="section-title">Unit data</h2>

      {message && (
        <p role="status" className="rounded bg-raised px-2 py-1.5 text-sm">
          {message}
        </p>
      )}

      {!available ? (
        <p className="text-sm text-muted">
          The unit tables aren&apos;t set up. Run the database migration first.
        </p>
      ) : (
        <>
          {latest ? (
            <div className="space-y-2">
              <p className="text-sm">
                Commit <span className="font-display tabular-nums">{latest.commitHash.slice(0, 7)}</span> from{" "}
                {formatDate(latest.commitDate.toISOString().slice(0, 10))}, loaded{" "}
                {formatDate(latest.loadedAt.toISOString().slice(0, 10))}.
              </p>
              <p className="text-xs text-muted">
                Source licence: {latest.licence === NO_LICENCE ? "none stated" : latest.licence}.
              </p>
              <UnitChangeLog summary={latest.changeSummary} />
            </div>
          ) : (
            <p className="text-sm text-muted">No unit data has been loaded yet.</p>
          )}

          <form action={refreshUnitsAction}>
            <CsrfField token={csrf} />
            <RefreshButton />
          </form>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Unit names to review (n={review.length})</h3>
            {review.length === 0 ? (
              <p className="text-sm text-muted">Every list unit has a match.</p>
            ) : (
              <ul className="space-y-3">
                {review.map((alias) => (
                  <li key={alias.id} className="rounded border border-line p-2 text-sm">
                    <p className="font-medium">
                      {alias.aliasName}{" "}
                      <span className="font-normal text-muted">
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
                          className="w-full rounded-control border border-line-strong bg-surface px-2 py-1.5"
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
                        className="rounded-control border border-line-strong px-3 py-1.5 text-sm"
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
  searchParams: Promise<{ error?: string; units?: string; settings?: string; cache?: string }>;
}) {
  const { error, units, settings, cache } = await searchParams;
  const csrf = await getCsrfToken();
  const admin = csrf !== null;
  const [counts, pointsSetting, fullPointsGames, unitMatches] = csrf
    ? await withDb((db) =>
        Promise.all([
          fetchGameCounts(db),
          fetchPointsSetting(db),
          countFullPointsGames(db),
          countUnitMatches(db),
        ]),
      )
    : [null, null, 0, null];

  return (
    <main className={`mx-auto space-y-4 px-4 py-6 ${admin ? "max-w-2xl" : "max-w-sm"}`}>
      <h1 className="page-title">Admin</h1>
      {admin ? (
        <>
          <AdminNav />
          {pointsSetting &&
            shouldOfferPointsSwitch(fullPointsGames, pointsSetting, POINTS_DEFAULT_SWITCH_THRESHOLD) && (
              <PointsSwitchBanner csrf={csrf!} fullPointsGames={fullPointsGames} />
            )}
          {unitMatches && unitMatches.unmatched > 0 && (
            <aside
              role="status"
              data-testid="unmatched-units-banner"
              className="rounded-card border border-ember/60 bg-ember/15 p-3 text-sm"
            >
              {unitMatches.unmatched} of {unitMatches.entries} list entries have no unit, so the units page
              and unit insights leave them out. Run <code>pnpm units:sync</code> against this database to
              match them.
            </aside>
          )}
          {counts && (
            <p className="text-sm" data-testid="admin-counts">
              {counts.confirmed} confirmed, {counts.draft} draft and {counts.deleted} deleted games.
            </p>
          )}
          {pointsSetting && (
            <StatsSettingsPanel
              csrf={csrf!}
              setting={pointsSetting}
              fullPointsGames={fullPointsGames}
              saved={settings === "saved"}
            />
          )}
          <section className="space-y-2 border-t border-line pt-4" data-testid="site-data">
            <h2 className="section-title">Site data</h2>
            {cache === "cleared" && (
              <p role="status" className="rounded bg-raised px-2 py-1.5 text-sm">
                Site data refreshed. Pages now show the latest from the database.
              </p>
            )}
            <p className="text-sm text-muted">
              Public pages use a cached copy of the league data, which your saves here refresh straight away. After
              running <code>pnpm seed</code> or <code>pnpm units:sync</code> against this database, refresh it here.
              Otherwise the copy updates within an hour.
            </p>
            <form action={refreshSiteDataAction}>
              <CsrfField token={csrf!} />
              <button type="submit" className="rounded-control border border-line-strong px-3 py-1.5 text-sm">
                Refresh site data
              </button>
            </form>
          </section>
          <section className="space-y-2 border-t border-line pt-4">
            <h2 className="section-title">Export</h2>
            <a href="/admin/export/all.json" className="inline-block rounded-control border border-line-strong px-3 py-2 text-sm">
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
              className="rounded-control border border-line-strong px-3 py-1.5 text-sm"
            >
              Sign out
            </button>
          </form>
          <UnitDataPanel csrf={csrf!} message={units ? REFRESH_MESSAGES[units] : undefined} />
        </>
      ) : (
        <form action={login} className="space-y-3">
          {error && (
            <p role="alert" className="text-sm text-loss">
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
              className="w-full rounded-control border border-line-strong bg-surface px-2 py-1.5"
            />
          </label>
          <button
            type="submit"
            className="rounded bg-ember px-3 py-1.5 text-sm font-medium text-on-ember"
          >
            Sign in
          </button>
        </form>
      )}
    </main>
  );
}
