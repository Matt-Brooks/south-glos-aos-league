import {
  normaliseTactics,
  parseEnhancement,
  regimentIndex,
  resolveFaction,
} from "../import/normalise";
import type { ImportUnit } from "../import/types";

export interface ParsedList {
  name: string;
  points: number;
  pointsLimit: number;
  sourceApp: string | null;
  /** Canonical faction name, or null when it isn't recognised. */
  faction: string | null;
  recordedFaction: string;
  battleFormation: string | null;
  battleFormationPoints: number | null;
  armyOfRenown: string | null;
  handbookYear: string | null;
  drops: number | null;
  wounds: number | null;
  spellLore: string | null;
  prayerLore: string | null;
  manifestationLore: string | null;
  manifestationLorePoints: number | null;
  tactics: string[];
  /** A battleplan named in the text, exactly as written. */
  battleplan: string | null;
  factionTerrain: string | null;
  factionTerrainPoints: number | null;
  units: ImportUnit[];
  regimentCount: number;
  unparsed: string[];
}

export type ListParseResult =
  | { ok: false; error: string }
  | {
      ok: true;
      list: ParsedList;
      /** The sum of every costed part of the list. */
      calculatedPoints: number;
      pointsMatch: boolean;
    };

const POINTS = /^(.*?)\s*\((\d+)(?:\s*points?)?\)\s*$/i;
const HEADER = /(\d{3,4})\s*\/\s*(\d{3,4})\s*pts/i;
const FOOTER = /^(Created with|App Version|App:|Server Version|Data Version)/i;
const NOT_A_FORMATION =
  /^(General['’]s Handbook|Drops:|Wounds:|Spell Lore|Prayer Lore|Manifestation Lore|Battle Tactics? Cards?:|Battle ?plan:|General['’]s Regiment$|Regiment \d+$|Faction Terrain$|Regiments of Renown$|Auxiliar)/i;

function splitPoints(text: string): [string, number | null] {
  const match = text.match(POINTS);
  return match ? [match[1].trim(), Number(match[2])] : [text.trim(), null];
}

function splitTactics(text: string): string[] {
  const parts = text.includes(",") ? text.split(",") : text.split(/\s+and\s+/i);
  return normaliseTactics(parts.map((p) => p.trim()).filter(Boolean)).tactics;
}

/** Sums every costed part, without counting an included enhancement twice. */
export function listTotal(
  list: Pick<
    ParsedList,
    | "units"
    | "factionTerrainPoints"
    | "battleFormationPoints"
    | "manifestationLorePoints"
  >,
): number {
  const units = list.units.reduce(
    (sum, unit) =>
      sum +
      (unit.points ?? 0) +
      unit.enhancements.reduce(
        (s, e) => s + (e.includedInUnitPoints ? 0 : (e.points ?? 0)),
        0,
      ),
    0,
  );
  return (
    units +
    (list.factionTerrainPoints ?? 0) +
    (list.battleFormationPoints ?? 0) +
    (list.manifestationLorePoints ?? 0)
  );
}

/** Markdown that wraps a whole line in chat apps: bold, italics, underline, strikethrough, spoilers and code. */
const WRAPPERS = ["**", "__", "~~", "||", "*", "_", "`"];

/**
 * One line with chat formatting removed. Sigdex copies lists for Discord by
 * default, inside a code block, and people paste lists through WhatsApp and
 * Discord, which add bold, quotes and escapes.
 */
export function cleanLine(raw: string): string {
  let line = raw
    // Invisible marks and odd spaces that phones and chat apps add.
    .replace(/[​-‏⁠﻿]/g, "")
    .replace(/[   ]/g, " ")
    .trim();
  // A code fence, alone or stuck to the first or last line: ```, ```text, ```Name 1990/2000 pts.
  line = line.replace(/^`{3,}[a-z]*$/i, "").replace(/^`{3,}/, "").replace(/`{3,}$/, "").trim();
  // Discord quotes: "> line" and ">>> line".
  line = line.replace(/^>{1,3}\s+/, "");
  // Markdown bullets become the bullet the exports use.
  line = line.replace(/^[-*+]\s+(?=\S)/, "• ");
  let changed = true;
  while (changed) {
    changed = false;
    for (const mark of WRAPPERS) {
      if (line.length > mark.length * 2 && line.startsWith(mark) && line.endsWith(mark)) {
        line = line.slice(mark.length, -mark.length).trim();
        changed = true;
      }
    }
  }
  // Escapes such as \* or \_ that Discord adds to keep characters literal.
  return line.replace(/\\([*_~`|>\\])/g, "$1").trim();
}

/** Parses a Sigdex or Warhammer app list export, with or without chat formatting. Never throws on bad input. */
export function parseList(text: string): ListParseResult {
  const lines = text
    .replace(/‎/g, "")
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((line) => line && !/^-+$/.test(line));

  const headerAt = lines.findIndex((line) => HEADER.test(line));
  if (headerAt === -1) {
    return { ok: false, error: "Couldn't find a line like 'Name 960/1000 pts'." };
  }
  const header = lines[headerAt].match(HEADER)!;
  const after = lines.slice(headerAt + 1);
  const created = after.find((line) => /^Created with/i.test(line));
  const rest = after.filter((line) => !FOOTER.test(line));
  const first = rest.shift();
  if (!first) return { ok: false, error: "The list has no faction line." };

  const list: ParsedList = {
    name: lines[headerAt].replace(HEADER, "").trim() || "Untitled list",
    points: Number(header[1]),
    pointsLimit: Number(header[2]),
    sourceApp: created
      ? /sigdex/i.test(created)
        ? "Sigdex"
        : "Warhammer Age of Sigmar: The App"
      : null,
    faction: null,
    recordedFaction: "",
    battleFormation: null,
    battleFormationPoints: null,
    armyOfRenown: null,
    handbookYear: null,
    drops: null,
    wounds: null,
    spellLore: null,
    prayerLore: null,
    manifestationLore: null,
    manifestationLorePoints: null,
    tactics: [],
    battleplan: null,
    factionTerrain: null,
    factionTerrainPoints: null,
    units: [],
    regimentCount: 0,
    unparsed: [],
  };

  const parts = first.split("|").map((part) => part.trim());
  if (parts[0].startsWith("Grand Alliance") && parts.length >= 3) {
    list.recordedFaction = parts[1];
    [list.battleFormation, list.battleFormationPoints] = splitPoints(parts[2]);
  } else if (parts.length === 2) {
    list.recordedFaction = parts[0];
    list.armyOfRenown = parts[1];
    if (rest[0] === "Army of Renown") rest.shift();
  } else {
    list.recordedFaction = parts[0];
    if (rest[0] && !NOT_A_FORMATION.test(rest[0])) {
      [list.battleFormation, list.battleFormationPoints] = splitPoints(rest.shift()!);
    }
  }
  list.faction = resolveFaction(list.recordedFaction);

  type Section = "header" | "regiment" | "terrain" | "renown";
  let section: Section = "header";
  let regiment = { index: 0, name: "" };
  let unit: ImportUnit | null = null;
  let highestIndex = -1;
  const renown: { name: string; points: number; units: string[] }[] = [];

  const openRegiment = (name: string) => {
    const index = regimentIndex(name) ?? highestIndex + 1;
    highestIndex = Math.max(highestIndex, index);
    regiment = { index, name };
    unit = null;
    section = "regiment";
    list.regimentCount += 1;
  };

  for (const line of rest) {
    let match: RegExpMatchArray | null;
    if (/^General['’]s Handbook/i.test(line)) {
      list.handbookYear = line.replace(/^General['’]s Handbook/i, "").trim();
    } else if ((match = line.match(/^Drops:\s*(\d+)/i))) {
      list.drops = Number(match[1]);
    } else if ((match = line.match(/^Wounds:\s*(\d+)/i))) {
      list.wounds = Number(match[1]);
    } else if ((match = line.match(/^Spell Lore\s*-\s*(.*)/i))) {
      list.spellLore = match[1].trim();
    } else if ((match = line.match(/^Prayer Lore\s*-\s*(.*)/i))) {
      list.prayerLore = match[1].trim();
    } else if ((match = line.match(/^Manifestation Lore\s*-\s*(.*)/i))) {
      [list.manifestationLore, list.manifestationLorePoints] = splitPoints(match[1]);
    } else if ((match = line.match(/^Battle Tactics? Cards?:\s*(.*)/i))) {
      list.tactics = splitTactics(match[1]);
    } else if ((match = line.match(/^Battle ?plan:\s*(.*)/i))) {
      list.battleplan = match[1].trim() || null;
    } else if (
      /^General['\u2019]s Regiment$/.test(line) ||
      /^Regiment \d+$/.test(line) ||
      /^Auxiliar/i.test(line)
    ) {
      openRegiment(line.replace("\u2019", "'"));
    } else if (/^Faction Terrain:?$/i.test(line)) {
      section = "terrain";
    } else if (line === "Regiments of Renown") {
      section = "renown";
    } else if (section === "header") {
      list.unparsed.push(line);
    } else if (section === "renown") {
      const [name, points] = splitPoints(line.replace(/^•\s*/, ""));
      if (points !== null) renown.push({ name, points, units: [] });
      else if (renown.length > 0) renown[renown.length - 1].units.push(name);
      else list.unparsed.push(line);
    } else if (section === "terrain") {
      // A list has one faction terrain piece. Anything after it is kept for the preview, never swapped in.
      if (line.startsWith("•") || list.factionTerrain !== null) list.unparsed.push(line);
      else [list.factionTerrain, list.factionTerrainPoints] = splitPoints(line);
    } else if (line.startsWith("•")) {
      const tag = line.replace(/^•\s*/, "");
      const current = unit as ImportUnit | null;
      if (!current) list.unparsed.push(line);
      else if (tag === "General") current.isGeneral = true;
      else if (tag === "Reinforced") current.isReinforced = true;
      else {
        const [name, points] = splitPoints(tag);
        current.enhancements.push(parseEnhancement({ name, points }));
      }
    } else {
      const [name, points] = splitPoints(line);
      unit = {
        position: list.units.length,
        regimentIndex: regiment.index,
        regimentName: regiment.name,
        name,
        points,
        isGeneral: false,
        isReinforced: false,
        kind: "unit",
        enhancements: [],
      };
      list.units.push(unit);
    }
  }

  for (const entry of renown) {
    highestIndex += 1;
    const base = {
      regimentIndex: highestIndex,
      regimentName: "Regiments of Renown",
      isGeneral: false,
      isReinforced: false,
      enhancements: [],
    };
    list.units.push({
      ...base,
      position: list.units.length,
      name: entry.name,
      points: entry.points,
      kind: "renown_regiment",
    });
    for (const name of entry.units) {
      list.units.push({
        ...base,
        position: list.units.length,
        name,
        points: null,
        kind: "renown_unit",
      });
    }
  }

  const calculatedPoints = listTotal(list);
  return {
    ok: true,
    list,
    calculatedPoints,
    pointsMatch: calculatedPoints === list.points,
  };
}

export type FormattableList = Pick<
  ParsedList,
  | "name"
  | "points"
  | "battleFormation"
  | "battleFormationPoints"
  | "armyOfRenown"
  | "handbookYear"
  | "drops"
  | "wounds"
  | "spellLore"
  | "prayerLore"
  | "manifestationLore"
  | "manifestationLorePoints"
  | "tactics"
  | "factionTerrain"
  | "factionTerrainPoints"
  | "units"
> & { faction: string };

const withPoints = (name: string, points: number | null) =>
  points === null ? name : `${name} (${points})`;

/** Writes a stored list as text, so imported lists can be edited. */
export function formatList(list: FormattableList): string {
  const limit =
    [1000, 1250, 1500, 2000].find((level) => level >= list.points) ?? list.points;
  const out = [`${list.name} ${list.points}/${limit} pts`];

  if (list.armyOfRenown) {
    out.push(`${list.faction} | ${list.armyOfRenown}`, "Army of Renown");
  } else {
    out.push(list.faction);
    if (list.battleFormation) {
      out.push(withPoints(list.battleFormation, list.battleFormationPoints));
    }
  }
  if (list.handbookYear) out.push(`General's Handbook ${list.handbookYear}`);
  if (list.drops !== null) out.push(`Drops: ${list.drops}`);
  if (list.wounds !== null) out.push(`Wounds: ${list.wounds}`);
  if (list.spellLore) out.push(`Spell Lore - ${list.spellLore}`);
  if (list.prayerLore) out.push(`Prayer Lore - ${list.prayerLore}`);
  if (list.manifestationLore) {
    out.push(
      `Manifestation Lore - ${list.manifestationLore}${
        list.manifestationLorePoints === null
          ? ""
          : ` (${list.manifestationLorePoints} Points)`
      }`,
    );
  }
  if (list.tactics.length > 0) {
    out.push(`Battle Tactic Cards: ${list.tactics.join(", ")}`);
  }

  const regular = list.units.filter((unit) => unit.kind === "unit");
  let current: number | null = null;
  for (const unit of regular) {
    if (unit.regimentIndex !== current) {
      current = unit.regimentIndex;
      out.push("", unit.regimentName);
    }
    out.push(withPoints(unit.name, unit.points));
    if (unit.isGeneral) out.push("• General");
    if (unit.isReinforced) out.push("• Reinforced");
    for (const e of unit.enhancements) {
      out.push(
        e.includedInUnitPoints
          ? `• ${e.name} - (${e.points}) Points`
          : `• ${withPoints(e.name, e.points)}`,
      );
    }
  }

  const renown = list.units.filter((unit) => unit.kind !== "unit");
  if (renown.length > 0) {
    out.push("", "Regiments of Renown");
    for (const unit of renown) {
      out.push(
        unit.kind === "renown_regiment"
          ? withPoints(unit.name, unit.points)
          : `• ${unit.name}`,
      );
    }
  }
  if (list.factionTerrain) {
    out.push(
      "",
      "Faction Terrain",
      withPoints(list.factionTerrain, list.factionTerrainPoints),
    );
  }
  return out.join("\n");
}
