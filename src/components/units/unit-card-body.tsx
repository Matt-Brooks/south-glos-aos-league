import type { PointsNote } from "@/lib/unit-data/matching";
import type { UnitCardData } from "@/lib/unit-data/queries";
import type { UnitWeapon } from "@/lib/unit-data/types";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded bg-black/[.05] px-1 py-1 text-center dark:bg-white/10">
      <dt className="text-[10px] text-foreground/70">{label}</dt>
      <dd className="text-sm font-bold">{value}</dd>
    </div>
  );
}

function WeaponTable({ title, weapons }: { title: string; weapons: UnitWeapon[] }) {
  if (weapons.length === 0) return null;
  const hasRange = weapons.some((weapon) => weapon.range);
  return (
    <div>
      <h4 className="text-xs font-semibold">{title}</h4>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={title}>
        <table className="w-full text-xs tabular-nums">
          <thead className="text-foreground/70">
            <tr>
              <th scope="col" className="py-0.5 pr-1 text-left font-medium">Weapon</th>
              {hasRange && <th scope="col" className="px-1 font-medium">Rng</th>}
              <th scope="col" className="px-1 font-medium">Atk</th>
              <th scope="col" className="px-1 font-medium">Hit</th>
              <th scope="col" className="px-1 font-medium">Wnd</th>
              <th scope="col" className="px-1 font-medium">Rnd</th>
              <th scope="col" className="pl-1 font-medium">Dmg</th>
            </tr>
          </thead>
          <tbody>
            {weapons.map((weapon) => (
              <tr key={weapon.name} className="border-t border-black/10 align-top dark:border-white/15">
                <th scope="row" className="py-0.5 pr-1 text-left font-medium">
                  {weapon.name}
                  {weapon.ability && (
                    <span className="block font-normal text-foreground/70">{weapon.ability}</span>
                  )}
                </th>
                {hasRange && <td className="px-1 text-center">{weapon.range ?? "–"}</td>}
                <td className="px-1 text-center">{weapon.attacks ?? "–"}</td>
                <td className="px-1 text-center">{weapon.hit ?? "–"}</td>
                <td className="px-1 text-center">{weapon.wound ?? "–"}</td>
                <td className="px-1 text-center">{weapon.rend ?? "–"}</td>
                <td className="pl-1 text-center">{weapon.damage ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function UnitCardBody({
  name,
  data,
  status,
  asOf,
  note,
}: {
  name: string;
  data: UnitCardData | null;
  status: "loading" | "ready" | "error";
  asOf: string;
  note: PointsNote | null;
}) {
  const stats = data
    ? (
        [
          ["Move", data.stats.move],
          ["Health", data.stats.health],
          ["Save", data.stats.save],
          ["Control", data.stats.control],
          ["Banish", data.stats.banishment],
        ] as [string, string | null][]
      ).filter((item): item is [string, string] => item[1] !== null)
    : [];

  return (
    <div className="space-y-2 text-left text-sm font-normal whitespace-normal">
      <h3 className="pr-7 font-semibold">{data?.name ?? name}</h3>

      {note && (
        <p className="rounded bg-yellow-100 px-2 py-1 text-xs text-yellow-900 dark:bg-yellow-900/50 dark:text-yellow-100">
          Points in this list: {note.listPoints}. Current data: {note.currentPoints}.
        </p>
      )}

      {status === "loading" && <p className="text-xs text-foreground/70">Loading unit details…</p>}
      {status === "error" && (
        <p className="text-xs text-foreground/70">Unit details couldn&apos;t be loaded.</p>
      )}

      {data && (
        <>
          {stats.length > 0 && (
            <dl className="grid grid-cols-4 gap-1">
              {stats.map(([label, value]) => (
                <Stat key={label} label={label} value={value} />
              ))}
            </dl>
          )}
          <WeaponTable title="Ranged weapons" weapons={data.weapons.filter((w) => w.type === "ranged")} />
          <WeaponTable title="Melee weapons" weapons={data.weapons.filter((w) => w.type === "melee")} />
          {data.abilities.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold">Abilities</h4>
              <ul className="space-y-1.5">
                {data.abilities.map((ability) => (
                  <li key={ability.name} className="text-xs">
                    <span className="font-medium">{ability.name}</span>
                    <span className="text-foreground/70">
                      {" "}
                      · {ability.type}
                      {ability.timing ? ` · ${ability.timing}` : ""}
                      {ability.cost ? ` · ${ability.cost}` : ""}
                    </span>
                    {ability.declare && (
                      <span className="block whitespace-pre-line">Declare: {ability.declare}</span>
                    )}
                    {ability.effect && (
                      <span className="block whitespace-pre-line">{ability.effect}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data.keywords.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold">Keywords</h4>
              <p className="flex flex-wrap gap-1">
                {data.keywords.map((keyword) => (
                  <span key={keyword} className="rounded bg-black/[.05] px-1 py-0.5 text-[10px] dark:bg-white/10">
                    {keyword}
                  </span>
                ))}
              </p>
            </div>
          )}
        </>
      )}

      <p className="border-t border-black/10 pt-1.5 text-[11px] text-foreground/70 dark:border-white/15">
        Unit stats as of {asOf} (current data, which may differ from the rules when this game was played)
      </p>
    </div>
  );
}
