import type { ImportEnhancement, RawEnhancement } from "./types";

export const LEAGUE_MEMBERS = ["Matt", "Thom", "Jonty", "Kurt"];
export const STAND_IN_PLAYERS = ["Matt (Thom)"];

export const FACTIONS: { name: string; aliases: string[] }[] = [
  { name: "Blades of Khorne", aliases: [] },
  { name: "Cities of Sigmar", aliases: [] },
  { name: "Flesh-eater Courts", aliases: ["Flesh Eater Courts"] },
  { name: "Gloomspite Gitz", aliases: ["Gitz"] },
  {
    name: "Hedonites of Slaanesh",
    aliases: ["Hedonites of Slannesh", "Hedonites of Slanesh"],
  },
  { name: "Helsmiths of Hashut", aliases: ["Helmsmiths of Hashut"] },
  { name: "Idoneth Deepkin", aliases: [] },
  { name: "Ironjawz", aliases: [] },
  { name: "Kharadron Overlords", aliases: ["Khadron Overlords"] },
  { name: "Kruleboyz", aliases: [] },
  { name: "Lumineth Realm-lords", aliases: ["Lumineth Realm Lords"] },
  { name: "Maggotkin of Nurgle", aliases: [] },
  { name: "Nighthaunt", aliases: [] },
  { name: "Ogor Mawtribes", aliases: [] },
  { name: "Ossiarch Bonereapers", aliases: ["OBR"] },
  { name: "Seraphon", aliases: [] },
  { name: "Skaven", aliases: [] },
  { name: "Slaves to Darkness", aliases: [] },
  { name: "Sons of Behemat", aliases: [] },
  { name: "Soulblight Gravelords", aliases: [] },
  { name: "Stormcast Eternals", aliases: ["Stormcast"] },
  { name: "Sylvaneth", aliases: [] },
];

const FACTION_LOOKUP = new Map(
  FACTIONS.flatMap((faction) =>
    [faction.name, ...faction.aliases].map(
      (label) => [label.toLowerCase(), faction.name] as const,
    ),
  ),
);

export function normalisePlayerName(name: string): string {
  return name.trim();
}

/** True when the source has no faction at all (BG Stats writes "undefined"). */
export function isMissingFaction(raw: string | null | undefined): boolean {
  const value = raw?.trim();
  return !value || value === "undefined";
}

/**
 * Returns the canonical faction, or null if it isn't recognised. Spearhead
 * roles look like "Skaven - Gnawpack", so anything after " - " is ignored.
 */
export function resolveFaction(raw: string | null | undefined): string | null {
  if (isMissingFaction(raw)) return null;
  const base = raw!.split(" - ")[0].trim().toLowerCase();
  return FACTION_LOOKUP.get(base) ?? null;
}

/** Parses a whole non-negative integer score. Blank or malformed gives null. */
export function parseScore(value: string | null | undefined): number | null {
  const trimmed = value?.trim();
  return trimmed && /^\d+$/.test(trimmed) ? Number(trimmed) : null;
}

export function parsePointsLevel(boardPoints: string): number | null {
  const match = boardPoints.match(/^(1000|1250|1500|2000) Points$/);
  return match ? Number(match[1]) : null;
}

/**
 * The official app writes some enhancements as "Loontouched - (20) Points".
 * Its unit points already include that cost, so it must not be added again.
 */
export function parseEnhancement(raw: RawEnhancement): ImportEnhancement {
  const match = raw.name.match(/^(.*?)\s*-\s*\((\d+)\)\s*Points?$/i);
  if (match && raw.points === null) {
    return {
      name: match[1],
      points: Number(match[2]),
      includedInUnitPoints: true,
    };
  }
  return { name: raw.name, points: raw.points, includedInUnitPoints: false };
}

/**
 * Repairs known export faults in battle tactic names: "Intercept and Recover"
 * split into two cards, and inconsistent capitals in "Master the Paths".
 */
export function normaliseTactics(raw: string[]): {
  tactics: string[];
  repaired: boolean;
} {
  const tactics: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === "Intercept" && raw[i + 1] === "Recover") {
      tactics.push("Intercept and Recover");
      i++;
    } else if (raw[i].toLowerCase() === "master the paths") {
      tactics.push("Master the Paths");
    } else {
      tactics.push(raw[i]);
    }
  }
  const repaired =
    tactics.length !== raw.length || tactics.some((t, i) => t !== raw[i]);
  return { tactics, repaired };
}

/** 0 for the General's Regiment, n for "Regiment n", otherwise null. */
export function regimentIndex(name: string): number | null {
  if (name === "General's Regiment") return 0;
  const match = name.match(/^Regiment (\d+)$/);
  return match ? Number(match[1]) : null;
}
