import Link from "next/link";
import type { PointsBreakdown } from "@/lib/armies/analysis";
import type { ArmyList } from "@/lib/armies/types";

const COLOURS = ["var(--chart-objectives)", "var(--chart-tactics)", "var(--chart-unsplit)"];

function SegmentBar({
  label,
  parts,
  total,
}: {
  label: string;
  parts: { name: string; value: number }[];
  total: number;
}) {
  return (
    <div>
      <div className="flex h-2 gap-0.5" role="img" aria-label={`${label}: ${parts.map((p) => `${p.name} ${p.value}`).join(", ")}`}>
        {parts.map((part, index) =>
          part.value > 0 ? (
            <span
              key={part.name}
              className="block rounded-sm"
              style={{ width: `${(part.value / total) * 100}%`, background: COLOURS[index] }}
            />
          ) : null,
        )}
      </div>
      <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs tabular-nums text-foreground/70">
        {parts.map((part) => (
          <span key={part.name}>
            {part.name} {part.value}
          </span>
        ))}
      </p>
    </div>
  );
}

function Key({ colour, label }: { colour: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: colour }} />
      {label}
    </span>
  );
}

export function PointsBars({
  items,
}: {
  items: { list: ArmyList; points: PointsBreakdown }[];
}) {
  return (
    <div className="space-y-3">
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <Key colour={COLOURS[0]} label="General's regiment / Heroes" />
        <Key colour={COLOURS[1]} label="Other regiments / Units" />
        <Key colour={COLOURS[2]} label="Terrain, formation, lore and renown" />
      </p>
      <ul className="grid gap-3 md:grid-cols-2" data-testid="points-breakdown">
        {items.map(({ list, points }) => (
          <li key={list.id} className="min-w-0 space-y-2 rounded-lg border border-black/10 p-3 dark:border-white/15">
            <p className="flex justify-between gap-2 text-sm">
              <Link href={`/aos/lists/${list.id}`} className="min-w-0 font-medium break-words underline underline-offset-2">
                {list.name}
              </Link>
              <span className="shrink-0 tabular-nums">{list.points} pts</span>
            </p>
            <SegmentBar
              label="Regiments"
              total={points.total}
              parts={[
                { name: "General's", value: points.generalsRegiment },
                { name: "Others", value: points.otherRegiments },
                { name: "Extras", value: points.other },
              ]}
            />
            <SegmentBar
              label="Roles"
              total={points.total}
              parts={[
                { name: "Heroes", value: points.heroes },
                { name: "Units", value: points.units },
                { name: "Extras", value: points.other },
              ]}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
