import { XMLParser } from "fast-xml-parser";
import type {
  UnitAbility,
  UnitCoreStats,
  UnitRecord,
  UnitWeapon,
} from "./types";

interface XmlCharacteristic {
  name?: string;
  text?: string | number;
}
interface XmlProfile {
  name?: string;
  typeName?: string;
  hidden?: string;
  characteristics?: { characteristic?: XmlCharacteristic[] };
}
interface XmlEntry {
  id?: string;
  name?: string;
  type?: string;
  hidden?: string;
  targetId?: string;
  profiles?: { profile?: XmlProfile[] };
  categoryLinks?: { categoryLink?: { name?: string }[] };
  costs?: { cost?: { name?: string; value?: string }[] };
  selectionEntries?: { selectionEntry?: XmlEntry[] };
  selectionEntryGroups?: { selectionEntryGroup?: XmlEntry[] };
}
interface XmlCatalogue {
  entryLinks?: { entryLink?: XmlEntry[] };
  sharedSelectionEntries?: { selectionEntry?: XmlEntry[] };
}

const ARRAY_TAGS = new Set([
  "selectionEntry",
  "selectionEntryGroup",
  "entryLink",
  "profile",
  "categoryLink",
  "characteristic",
  "cost",
]);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  textNodeName: "text",
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name) => ARRAY_TAGS.has(name),
});

/** Optional upgrades that aren't part of the unit's own warscroll. */
const SKIPPED_GROUPS = /anvil of apotheosis/i;

/** Removes BattleScribe's formatting markers, keeping line breaks. */
export function cleanRulesText(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/\*+|\^\^/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function characteristics(profile: XmlProfile) {
  const values = new Map<string, string>();
  for (const item of profile.characteristics?.characteristic ?? []) {
    if (!item.name) continue;
    const text = cleanRulesText(String(item.text ?? ""));
    if (text && text !== "-") values.set(item.name, text);
  }
  return (name: string) => values.get(name) ?? null;
}

function collectProfiles(entry: XmlEntry, found: XmlProfile[]) {
  for (const profile of entry.profiles?.profile ?? []) {
    if (profile.hidden !== "true") found.push(profile);
  }
  for (const child of entry.selectionEntries?.selectionEntry ?? []) {
    if (child.hidden !== "true") collectProfiles(child, found);
  }
  for (const group of entry.selectionEntryGroups?.selectionEntryGroup ?? []) {
    if (group.hidden !== "true" && !SKIPPED_GROUPS.test(group.name ?? "")) {
      collectProfiles(group, found);
    }
  }
}

function toWeapon(profile: XmlProfile): UnitWeapon {
  const get = characteristics(profile);
  return {
    name: profile.name ?? "",
    type: profile.typeName === "Ranged Weapon" ? "ranged" : "melee",
    range: get("Rng"),
    attacks: get("Atk"),
    hit: get("Hit"),
    wound: get("Wnd"),
    rend: get("Rnd"),
    damage: get("Dmg"),
    ability: get("Ability"),
  };
}

function toAbility(profile: XmlProfile): UnitAbility {
  const get = characteristics(profile);
  const type = /\(([^)]+)\)/.exec(profile.typeName ?? "")?.[1] ?? "Ability";
  return {
    name: profile.name ?? "",
    type,
    timing: get("Timing"),
    cost: get("Cost") ?? get("Casting Value") ?? get("Chanting Value"),
    declare: get("Declare"),
    effect: get("Effect"),
    keywords: get("Keywords"),
  };
}

const uniqueBy = <T>(items: T[], keyOf: (item: T) => string) => [
  ...new Map(items.map((item) => [keyOf(item), item])).values(),
];

function toStats(profiles: XmlProfile[]): UnitCoreStats {
  const core =
    profiles.find((p) => p.typeName === "Unit") ??
    profiles.find((p) => p.typeName === "Manifestation");
  const get = core ? characteristics(core) : () => null;
  return {
    move: get("Move"),
    health: get("Health"),
    save: get("Save"),
    control: get("Control"),
    banishment: get("Banishment"),
  };
}

const catalogueName = (file: string) => file.replace(/\.(cat|gst)$/, "");

function factionOf(catalogue: string): string {
  return catalogue.split(" - ")[0];
}

/** Parses BattleScribe game system and catalogue files into unit records. */
export function parseBattleScribe(
  files: { name: string; text: string }[],
): UnitRecord[] {
  const pointsByTarget = new Map<string, Record<string, number>>();
  const units: { entry: XmlEntry; catalogue: string }[] = [];

  for (const file of files) {
    if (file.name.startsWith("Path to Glory")) continue;
    const parsed = parser.parse(file.text) as {
      catalogue?: XmlCatalogue;
      gameSystem?: XmlCatalogue;
    };
    const root = parsed.catalogue ?? parsed.gameSystem;
    if (!root) continue;
    const catalogue = catalogueName(file.name);

    for (const link of root.entryLinks?.entryLink ?? []) {
      const cost = link.costs?.cost?.find((item) => item.name === "pts");
      const points = Number(cost?.value);
      if (link.targetId && cost && Number.isFinite(points)) {
        const current = pointsByTarget.get(link.targetId) ?? {};
        current[catalogue] = points;
        pointsByTarget.set(link.targetId, current);
      }
    }
    for (const entry of root.sharedSelectionEntries?.selectionEntry ?? []) {
      if (entry.type === "unit" && entry.id && entry.name) {
        units.push({ entry, catalogue });
      }
    }
  }

  const records = units.map(({ entry, catalogue }) => {
    const profiles: XmlProfile[] = [];
    collectProfiles(entry, profiles);
    const faction = factionOf(catalogue);
    const pointsByCatalogue = pointsByTarget.get(entry.id!) ?? {};
    const sortedCatalogues = Object.keys(pointsByCatalogue).sort();
    const defaultCatalogue = pointsByCatalogue[faction] !== undefined
      ? faction
      : sortedCatalogues[0];
    return {
      sourceId: entry.id!,
      name: entry.name!.trim(),
      faction,
      points: defaultCatalogue ? pointsByCatalogue[defaultCatalogue] : null,
      pointsByCatalogue,
      stats: toStats(profiles),
      weapons: uniqueBy(
        profiles
          .filter((p) => p.typeName === "Melee Weapon" || p.typeName === "Ranged Weapon")
          .map(toWeapon),
        (weapon) => `${weapon.type}|${weapon.name}`,
      ),
      abilities: uniqueBy(
        profiles.filter((p) => p.typeName?.startsWith("Ability")).map(toAbility),
        (ability) => ability.name,
      ),
      keywords: [
        ...new Set(
          (entry.categoryLinks?.categoryLink ?? []).flatMap((link) =>
            link.name ? [link.name] : [],
          ),
        ),
      ],
    };
  });

  return uniqueBy(records, (record) => record.sourceId).sort(
    (a, b) => a.name.localeCompare(b.name) || a.sourceId.localeCompare(b.sourceId),
  );
}
