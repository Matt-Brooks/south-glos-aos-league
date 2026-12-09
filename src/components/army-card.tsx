import Link from "next/link";
import type { ReactNode } from "react";
import { ListMatch } from "@/components/matches";
import { RulesBadge } from "@/components/rules-badge";
import { TacticCards } from "@/components/tactic-cards";
import { Badge, FactionName } from "@/components/ui/badge";
import { FirstAppearanceBadge } from "@/components/units/first-appearance-badge";
import { UnitLabel } from "@/components/units/unit-label";
import { factionColour } from "@/lib/design/factions";
import type { Army, ArmyUnit, SeatView } from "@/lib/games";
import { dropsOf } from "@/lib/armies/drops";
import type { TacticCardView } from "@/lib/reference/queries";
import type { UnitIndex } from "@/lib/unit-data/matching";

/** Each regiment, auxiliary unit and Regiment of Renown is one drop, unless the list states its drops. */
function armyDrops(army: Army): string | null {
  const drops = dropsOf({
    drops: army.drops,
    units: army.regiments.flatMap((regiment) =>
      regiment.units.map((unit) => ({ kind: unit.kind, regimentIndex: regiment.index, regimentName: regiment.name })),
    ),
  });
  return drops === null ? null : String(drops);
}

const withPoints = (name: string, points: number | null) =>

  points === null ? name : `${name} (${points})`;

function Fact({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="flex justify-between gap-3 text-sm">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="text-right break-words">{value}</dd>
    </div>
  );
}

function Unit({
  unit,
  unitIndex,
  faction,
  armyOfRenown,
}: {
  unit: ArmyUnit;
  unitIndex: UnitIndex;
  faction: string | null;
  armyOfRenown: string | null;
}) {
  return (
    <li className={`py-1 text-sm ${unit.kind === "renown_unit" ? "pl-3" : ""}`}>
      <div className="flex justify-between gap-2">
        <span className="break-words">
          {unit.kind === "renown_regiment" ? (
            unit.name
          ) : (
            <UnitLabel
              name={unit.name}
              index={unitIndex}
              faction={faction}
              armyOfRenown={armyOfRenown}
              listPoints={unit.points}
              isReinforced={unit.isReinforced}
              includedPoints={unit.enhancements.reduce(
                (sum, e) => sum + (e.includedInUnitPoints ? (e.points ?? 0) : 0),
                0,
              )}
            />
          )}
          {unit.isGeneral && (
            <span className="ml-1.5 rounded bg-ember px-1 py-0.5 text-[10px] font-semibold text-on-ember uppercase">
              General
            </span>
          )}
          {unit.isHero && (
            <span className="ml-1.5 inline-block align-middle" data-testid="hero-marker">
              <Badge tone="steel">Hero</Badge>
            </span>
          )}
          {unit.isReinforced && (
            <span className="ml-1.5 inline-block align-middle" data-testid="reinforced-marker">
              <Badge>Reinforced</Badge>
            </span>
          )}
          {unit.firstSeen && <FirstAppearanceBadge info={unit.firstSeen} />}
          {unit.newToLeague && (
            <span className="ml-1.5 inline-block align-middle" data-testid="new-to-league">
              <Badge tone="ember">New to the league</Badge>
            </span>
          )}
        </span>
        {unit.points !== null && (
          <span className="shrink-0 font-display tabular-nums">{unit.points}</span>
        )}
      </div>
      {unit.enhancements.map((enhancement) => (
        <p key={enhancement.name} className="pl-3 text-xs text-muted">
          {enhancement.name}
          {enhancement.points !== null &&
            (enhancement.includedInUnitPoints
              ? ` (${enhancement.points}, included)`
              : ` (+${enhancement.points})`)}
        </p>
      ))}
    </li>
  );
}

/** A list's choices and regiments, used on game and list pages. */
export function ArmyDetails({
  army,
  points,
  battleFormation,
  unitIndex,
  faction,
}: {
  army: Army;
  points: number | null;
  battleFormation: string | null;
  unitIndex: UnitIndex;
  faction: string | null;
}) {
  return (
    <>
      <dl className="space-y-1">
        <Fact label="Points" value={String(points)} />
        <Fact
          label="Formation"
          value={
            battleFormation
              ? withPoints(battleFormation, army.battleFormationPoints)
              : null
          }
        />
        <Fact label="Drops" value={armyDrops(army)} />
        <Fact label="Army of Renown" value={army.armyOfRenown} />
        <Fact label="Spell lore" value={army.spellLore} />
        <Fact label="Prayer lore" value={army.prayerLore} />
        <Fact
          label="Manifestations"
          value={
            army.manifestationLore
              ? withPoints(army.manifestationLore, army.manifestationLorePoints)
              : null
          }
        />
        <Fact
          label="Terrain"
          value={
            army.factionTerrain
              ? withPoints(army.factionTerrain, army.factionTerrainPoints)
              : null
          }
        />
        <Fact
          label="Tactics"
          value={army.tactics.map((t) => t.tactic).join(", ") || "Not recorded"}
        />
      </dl>

      <div className="space-y-3">
        {army.regiments.map((regiment) => (
          <div key={regiment.index}>
            <h3 className="border-b border-line pb-1 text-sm font-semibold">
              {regiment.name}
            </h3>
            <ul>
              {regiment.units.map((unit) => (
                <Unit
                  key={unit.id}
                  unit={unit}
                  unitIndex={unitIndex}
                  faction={faction}
                  armyOfRenown={army.armyOfRenown}
                />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}

export function ArmyCard({
  seat,
  army,
  unitIndex,
  tacticCards,
  admin,
  children,
}: {
  seat: SeatView;
  admin: boolean;
  army: Army | undefined;
  unitIndex: UnitIndex;
  /** The list's chosen cards with their three tactics. */
  tacticCards?: TacticCardView[];
  /** Extra controls, such as the admin rules override. */
  children?: ReactNode;
}) {
  return (
    <section
      data-testid={`seat-${seat.player}`}
      className="plate min-w-0 space-y-3 border-t-3 p-4"
      style={{ borderTopColor: factionColour(seat.faction) }}
    >
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-heading font-semibold tracking-wide uppercase">
            {seat.player}
            {seat.isWinner && (
              <span className="ml-2 text-xs font-medium text-win">
                Won
              </span>
            )}
          </h2>
          <p className={`font-display text-3xl leading-none font-bold tabular-nums ${seat.isWinner ? "text-brass" : ""}`}>{seat.score ?? "–"}</p>
        </div>
        <p className="text-sm text-muted">
          <FactionName faction={seat.faction} />
        </p>
      </div>

      <ListMatch seat={seat} admin={admin} flagLow />
      {seat.listId !== null && (
        <RulesBadge
          faction={seat.faction}
          release={seat.release}
          rulesSource={seat.rulesSource}
          rulesSourceBasis={seat.rulesSourceBasis}
        />
      )}
      {seat.listId !== null && (
        <Link
          href={`/aos/lists/${seat.listId}`}
          className="block text-sm underline underline-offset-2"
        >
          View full list and versions
        </Link>
      )}

      {seat.listId !== null && (
        <TacticCards cards={tacticCards} certain={!admin || seat.listMatchConfidence === "High"} />
      )}

      {army && (
        <ArmyDetails
          army={army}
          points={seat.listPoints}
          battleFormation={seat.battleFormation}
          unitIndex={unitIndex}
          faction={seat.faction}
        />
      )}

      {children}
    </section>
  );
}
