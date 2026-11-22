import type { ListParseResult } from "@/lib/list-parser";
import type { PastedListNames } from "@/lib/reference/resolve";

/** Shows what was understood from a pasted list before it can be saved. */
export function ListPreview({
  result,
  override,
  onOverride,
  names,
}: {
  result: ListParseResult;
  override: boolean;
  onOverride: (value: boolean) => void;
  /** How the pasted names matched this handbook. */
  names?: PastedListNames | null;
}) {
  if (!result.ok) {
    return (
      <p role="alert" className="text-sm text-red-700 dark:text-red-400">
        {result.error}
      </p>
    );
  }
  const { list, calculatedPoints, pointsMatch } = result;
  const regiments = [...new Set(list.units.map((unit) => unit.regimentIndex))].map((index) => ({
    index,
    units: list.units.filter((unit) => unit.regimentIndex === index),
  }));
  const lores = [
    list.spellLore && `Spell: ${list.spellLore}`,
    list.prayerLore && `Prayer: ${list.prayerLore}`,
    list.manifestationLore &&
      `Manifestation: ${list.manifestationLore}${
        list.manifestationLorePoints === null ? "" : ` (${list.manifestationLorePoints})`
      }`,
  ].filter(Boolean);

  return (
    <div data-testid="list-preview" className="space-y-2 rounded border border-black/10 p-3 text-sm dark:border-white/15">
      <p className="font-semibold break-words">{list.name}</p>
      <p>
        {list.faction ?? `Unrecognised faction: ${list.recordedFaction}`}
        {list.battleFormation ? ` · ${list.battleFormation}` : ""}
        {list.armyOfRenown ? ` · ${list.armyOfRenown}` : ""}
      </p>
      <p data-testid="preview-points" className={pointsMatch ? "" : "font-medium text-red-700 dark:text-red-400"}>
        {pointsMatch
          ? `${list.points} points, adds up correctly`
          : `States ${list.points} points but adds up to ${calculatedPoints}`}
      </p>
      {regiments.map(({ index, units }) => (
        <div key={index}>
          <p className="text-xs font-semibold">{units[0].regimentName}</p>
          <ul>
            {units.map((unit) => (
              <li key={unit.position} className="break-words">
                {unit.name}
                {unit.points === null ? "" : ` (${unit.points})`}
                {unit.isGeneral ? " · General" : ""}
                {unit.isReinforced ? " · Reinforced" : ""}
                {unit.enhancements.map((e) => ` · ${e.name}${e.points === null ? "" : ` (${e.points})`}`).join("")}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p>Tactics in text: {list.tactics.length > 0 ? list.tactics.join(", ") : "none listed"}</p>
      {names && names.unrecognisedCards.length > 0 && (
        <p data-testid="unrecognised-cards" className="font-medium text-red-700 dark:text-red-400">
          Unrecognised: {names.unrecognisedCards.join(", ")}. Pick the right cards from the dropdowns.
        </p>
      )}
      {names?.battleplan && (
        <p data-testid={names.battleplanUnrecognised ? "unrecognised-plan" : undefined} className={names.battleplanUnrecognised ? "font-medium text-red-700 dark:text-red-400" : ""}>
          Battleplan in text: {names.battleplan}
          {names.battleplanUnrecognised ? " (unrecognised). Pick the right one from the dropdown." : ""}
        </p>
      )}
      <p>
        Terrain: {list.factionTerrain ?? "none"}
        {list.factionTerrainPoints === null ? "" : ` (${list.factionTerrainPoints})`}
      </p>
      <p>Lores: {lores.length > 0 ? lores.join(", ") : "none"}</p>
      {list.unparsed.length > 0 && (
        <p className="text-amber-800 dark:text-amber-300">
          Lines not understood: {list.unparsed.join("; ")}
        </p>
      )}
      {!pointsMatch && (
        <label className="flex min-h-11 items-center gap-2 font-medium">
          <input type="checkbox" checked={override} onChange={(e) => onOverride(e.target.checked)} className="size-5" />
          Save anyway, keeping the stated {list.points} points
        </label>
      )}
    </div>
  );
}
