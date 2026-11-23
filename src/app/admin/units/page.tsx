import type { Metadata } from "next";
import { AdminNav, CsrfField } from "@/components/admin/admin-nav";
import { Badge } from "@/components/ui/badge";
import { withDb } from "@/db";
import { requireAdminPage } from "@/lib/admin/guard";
import { fetchAdminUnits, type AdminUnit } from "@/lib/units/admin";
import { buildNormalisationReport } from "@/lib/units/report";
import { unitAction, unitHeroesAction, unitNameAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin units", robots: { index: false } };

const control = "rounded-control border border-line-strong bg-surface px-2 py-1.5 text-sm";
const button = "rounded-control border border-line-strong px-3 py-1.5 text-sm";

function heroDefault(unit: AdminUnit): "hero" | "unit" | "" {
  if (unit.isHero !== null) return unit.isHero ? "hero" : "unit";
  return unit.suggestHero ? "hero" : "";
}

function HeroSource({ unit }: { unit: AdminUnit }) {
  if (unit.heroSource === "unit_data") return <span className="text-xs text-muted">From unit data</span>;
  if (unit.heroSource === "manual") return <span className="text-xs text-muted">Set by an admin</span>;
  if (unit.suggestHero) return <Badge tone="brass">Suggested: hero</Badge>;
  return <Badge tone="loss">Not classified</Badge>;
}

function UnitTools({ unit, others, csrf }: { unit: AdminUnit; others: AdminUnit[]; csrf: string }) {
  return (
    <details className="plate p-3 text-sm" data-testid={`admin-unit-${unit.name}`}>
      <summary className="cursor-pointer">
        <span className="font-medium">{unit.name}</span>{" "}
        <span className="text-xs text-muted">
          {unit.faction ?? "No faction"} · {unit.entries} {unit.entries === 1 ? "entry" : "entries"}
          {unit.baseName && ` · variant of ${unit.baseName}`}
        </span>
      </summary>
      <div className="mt-3 space-y-3">
        <div>
          <h4 className="text-xs font-semibold text-muted">Written as</h4>
          <ul className="mt-1 space-y-2">
            {unit.aliases.map((alias) => (
              <li key={alias.id} className="flex flex-wrap items-center gap-2">
                <span className="break-words">{alias.name}</span>
                {alias.status === "review" && <Badge tone="brass">Needs review</Badge>}
                {alias.status === "confirmed" && <Badge tone="steel">Confirmed</Badge>}
                <form action={unitNameAction} className="flex flex-wrap items-center gap-2">
                  <CsrfField token={csrf} />
                  <input type="hidden" name="aliasId" value={alias.id} />
                  <input type="hidden" name="op" value="move" />
                  <label className="sr-only" htmlFor={`move-${alias.id}`}>
                    Move {alias.name} to
                  </label>
                  <select id={`move-${alias.id}`} name="unitId" required defaultValue="" className={control}>
                    <option value="" disabled>
                      Move to unit…
                    </option>
                    {others.map((other) => (
                      <option key={other.id} value={other.id}>
                        {other.name}
                      </option>
                    ))}
                  </select>
                  <button type="submit" className={button}>
                    Move
                  </button>
                </form>
                {unit.aliases.length > 1 && (
                  <form action={unitNameAction}>
                    <CsrfField token={csrf} />
                    <input type="hidden" name="aliasId" value={alias.id} />
                    <input type="hidden" name="op" value="split" />
                    <button type="submit" className={button}>
                      Make its own unit
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </div>
        <form action={unitAction} className="flex flex-wrap items-end gap-2">
          <CsrfField token={csrf} />
          <input type="hidden" name="unitId" value={unit.id} />
          <input type="hidden" name="op" value="rename" />
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-xs font-medium">Canonical name</span>
            <input name="name" defaultValue={unit.name} required maxLength={200} className={`${control} w-full`} />
          </label>
          <button type="submit" className={button}>
            Rename
          </button>
        </form>
        <form action={unitAction} className="flex flex-wrap items-end gap-2">
          <CsrfField token={csrf} />
          <input type="hidden" name="unitId" value={unit.id} />
          <input type="hidden" name="op" value="merge" />
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-xs font-medium">Merge into</span>
            <select name="intoId" required defaultValue="" className={`${control} w-full`}>
              <option value="" disabled>
                Choose a unit…
              </option>
              {others.map((other) => (
                <option key={other.id} value={other.id}>
                  {other.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={button}>
            Merge
          </button>
        </form>
      </div>
    </details>
  );
}

export default async function AdminUnitsPage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string; error?: string }>;
}) {
  const csrf = await requireAdminPage();
  const { done, error } = await searchParams;
  const [unitList, report] = await withDb((db) => Promise.all([fetchAdminUnits(db), buildNormalisationReport(db)]));
  const used = unitList.filter((unit) => unit.entries > 0);
  const unclassified = used.filter((unit) => unit.isHero === null);

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
      <h1 className="page-title">Units (n={used.length})</h1>
      <AdminNav />
      {done && (
        <p role="status" className="rounded bg-raised px-2 py-1.5 text-sm">
          {done}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-loss">
          {error}
        </p>
      )}

      <section className="space-y-3 border-t border-line pt-4" data-testid="normalisation-report">
        <h2 className="section-title">Name review</h2>
        <p className="text-sm text-muted">
          Each full entry name is its own unit, so loadouts stay separate. Names merge on their own only when they differ by
          case, spacing or apostrophes. A likely typo is counted as the closest unit and listed here until you decide.
        </p>

        <div>
          <h3 className="text-sm font-semibold">Waiting for review ({report.review.length})</h3>
          {report.review.length === 0 ? (
            <p className="text-sm text-muted">Nothing to review.</p>
          ) : (
            <ul className="mt-1 space-y-2" data-testid="names-to-review">
              {report.review.map((row) => (
                <li key={row.aliasId} className="plate space-y-2 p-2 text-sm">
                  <p>
                    <span className="font-medium">{row.name}</span> is counted as <span className="font-medium">{row.unit}</span>.
                  </p>
                  {row.reason && <p className="text-xs text-muted">{row.reason}</p>}
                  <div className="flex flex-wrap gap-2">
                    <form action={unitNameAction}>
                      <CsrfField token={csrf} />
                      <input type="hidden" name="aliasId" value={row.aliasId} />
                      <input type="hidden" name="op" value="confirm" />
                      <button type="submit" className={button}>
                        Same unit
                      </button>
                    </form>
                    <form action={unitNameAction}>
                      <CsrfField token={csrf} />
                      <input type="hidden" name="aliasId" value={row.aliasId} />
                      <input type="hidden" name="op" value="split" />
                      <button type="submit" className={button}>
                        Different unit
                      </button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <details className="text-sm">
          <summary className="cursor-pointer font-medium">
            Close names kept separate ({report.ambiguous.length})
          </summary>
          <ul className="mt-1 space-y-1">
            {report.ambiguous.map((row) => (
              <li key={`${row.a}|${row.b}`}>
                <span className="font-medium">{row.a}</span> and <span className="font-medium">{row.b}</span>
                <span className="block text-xs text-muted">{row.reason}</span>
              </li>
            ))}
          </ul>
        </details>
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">
            Spellings merged automatically ({report.merged.length})
          </summary>
          <ul className="mt-1 space-y-1">
            {report.merged.map((row) => (
              <li key={row.unit}>
                <span className="font-medium">{row.unit}</span>: {row.spellings.join(", ")}
              </li>
            ))}
          </ul>
        </details>
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Confirmed by an admin ({report.confirmed.length})</summary>
          <ul className="mt-1 space-y-1">
            {report.confirmed.map((row) => (
              <li key={row.name}>
                {row.name} is {row.unit}
              </li>
            ))}
          </ul>
        </details>
      </section>

      <section className="space-y-3 border-t border-line pt-4" data-testid="hero-flags">
        <h2 className="section-title">Heroes</h2>
        <p className="text-sm text-muted">
          {unclassified.length === 0
            ? "Every unit is classified."
            : `${unclassified.length} of ${used.length} units aren't classified yet, so hero cards show 'Hero data incomplete'.`}{" "}
          Unit data&apos;s HERO keyword is used where a unit matches it. A unit that is ever a general or carries an
          enhancement is pre-filled as a hero: check it before saving. Your choice always wins over unit data.
        </p>
        <form action={unitHeroesAction} className="space-y-2">
          <CsrfField token={csrf} />
          <ul className="divide-y divide-line">
            {used.map((unit) => (
              <li key={unit.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
                <span className="min-w-0 break-words">
                  {unit.name} <HeroSource unit={unit} />
                </span>
                <label>
                  <span className="sr-only">Hero status of {unit.name}</span>
                  <select name={`hero-${unit.id}`} defaultValue={heroDefault(unit)} className={control}>
                    <option value="">Unknown</option>
                    <option value="hero">Hero</option>
                    <option value="unit">Not a hero</option>
                  </select>
                </label>
              </li>
            ))}
          </ul>
          <button type="submit" className="rounded-control bg-ember px-3 py-1.5 text-sm font-medium text-on-ember">
            Save hero flags
          </button>
        </form>
      </section>

      <section className="space-y-2 border-t border-line pt-4">
        <h2 className="section-title">Fix names</h2>
        <p className="text-sm text-muted">Rename a unit, merge two units, or move a written name to the right unit.</p>
        <div className="space-y-2">
          {used.map((unit) => (
            <UnitTools key={unit.id} unit={unit} others={used.filter((other) => other.id !== unit.id)} csrf={csrf} />
          ))}
        </div>
      </section>
    </main>
  );
}
