import type { UnitChangeSummary } from "@/lib/unit-data/types";

function Group({ title, items }: { title: string; items: string[] }) {
  return (
    <details className="text-sm" open={items.length > 0 && items.length <= 10}>
      <summary className={items.length > 0 ? "cursor-pointer" : ""}>
        {title}: <span className="font-semibold tabular-nums">{items.length}</span>
      </summary>
      {items.length > 0 && (
        <ul className="mt-1 max-h-48 list-disc space-y-0.5 overflow-y-auto pl-5 text-xs">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </details>
  );
}

export function UnitChangeLog({ summary }: { summary: UnitChangeSummary }) {
  return (
    <div className="space-y-1" data-testid="unit-change-log">
      <p className="text-sm">
        {summary.totalUnits} units loaded.
        {summary.baseline && " This was the first load, so there are no changes to compare."}
      </p>
      {summary.licenceChanged && (
        <p className="rounded bg-yellow-100 px-2 py-1 text-xs text-yellow-900 dark:bg-yellow-900/50 dark:text-yellow-100">
          Source licence changed from {summary.licenceChanged.from} to {summary.licenceChanged.to}.
        </p>
      )}
      <Group title="Added" items={summary.added} />
      <Group title="Removed" items={summary.removed} />
      <Group title="Renamed" items={summary.renamed.map((r) => `${r.from} to ${r.to}`)} />
      <Group
        title="Points changed"
        items={summary.pointsChanged.map(
          (p) => `${p.name}: ${p.from ?? "none"} to ${p.to ?? "none"}`,
        )}
      />
      <Group
        title="Stats changed"
        items={summary.statsChanged.map((s) => `${s.name}: ${s.fields.join(", ")}`)}
      />
      <Group
        title="Aliases no longer matching"
        items={summary.staleAliases.map((a) => `${a.alias} (${a.faction})`)}
      />
      <p className="text-sm">
        List names to review: <span className="font-semibold tabular-nums">{summary.unmatchedNames}</span>
      </p>
    </div>
  );
}
