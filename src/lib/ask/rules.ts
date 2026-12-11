import type { UnitCardData } from "../unit-data/queries";
import type { UnitWeapon } from "../unit-data/types";
import type { Answerer, AskAnswer, TableContext, TableUnit } from "./types";

/**
 * A rule-based answerer: finds the unit by a forgiving name match, then the
 * figure by keyword. It only reads the unit data and never guesses.
 */

const FILLER = new Set([
  "a", "about", "an", "and", "are", "can", "do", "does", "for", "get", "got", "has", "have",
  "her", "his", "how", "in", "is", "it", "its", "many", "me", "much", "my", "of", "on", "show",
  "tell", "that", "the", "their", "them", "there", "they", "this", "to", "unit", "units", "what",
  "whats", "which", "with", "your", "s", "again", "please", "value", "roll",
]);

/** Words that ask for a figure, so they never count towards a unit's name. */
const FIGURE_WORDS = new Set([
  "ward", "wards", "save", "saves", "armour", "armor", "move", "movement", "speed", "far", "health",
  "wound", "wounds", "control", "oc", "banish", "banishment", "keyword", "keywords", "attack",
  "attacks", "hit", "rend", "damage", "dmg", "range", "weapon", "weapons", "profile", "ability",
  "abilities", "rule", "rules", "stats", "warscroll", "melee", "ranged", "shoot", "shooting",
  "combat",
]);

/** Lower case, possessives dropped, punctuation turned to spaces. */
export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']s\b/g, "")
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9+]+/g, " ")
    .trim();
}

const words = (text: string) => normalise(text).split(" ").filter(Boolean);

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length];
}

const similarity = (a: string, b: string) => 1 - editDistance(a, b) / Math.max(a.length, b.length, 1);

/**
 * A rough "sounds like" spelling: similar sounds folded together, doubled
 * letters single, and vowels dropped after the first letter. Speech
 * recognition spells made-up names as ordinary words, so "ask her gun" and
 * "askurgan" end up close.
 */
export function soundKey(text: string): string {
  const folded = text
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/ph/g, "f")
    .replace(/wh/g, "w")
    .replace(/gh/g, "g")
    .replace(/ck/g, "k")
    .replace(/q/g, "k")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/c/g, "k")
    .replace(/x/g, "ks")
    .replace(/z/g, "s")
    .replace(/(.)\1+/g, "$1");
  return folded.slice(0, 1) + folded.slice(1).replace(/[aeiouyhw]/g, "");
}

const sharedPrefix = (a: string, b: string) => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
};

/** The words of a question that could name a unit, and the same run together. */
export interface QuestionWords {
  tokens: string[];
  compact: string;
  /** Every word but figure words, filler included, for names heard as several small words ("ask her gun"). */
  spoken: string[];
}

function questionWords(tokens: string[]): QuestionWords {
  const spoken = tokens.filter((token) => !FIGURE_WORDS.has(token));
  const kept = spoken.filter((token) => !FILLER.has(token));
  return { tokens: kept, compact: kept.join(""), spoken };
}

/** How well one word of a name was heard, from 0 to 1. */
function wordMatch(word: string, question: QuestionWords): number {
  if (question.tokens.includes(word)) return 1;
  // "death rattle" for "Deathrattle".
  if (word.length >= 5 && question.compact.includes(word)) return 1;
  let best = 0;
  for (const heard of question.tokens) {
    const close = similarity(word, heard);
    if (close >= 0.7) best = Math.max(best, close);
    // "walves" for "wolves".
    if (Math.min(word.length, heard.length) >= 4 && soundKey(word) === soundKey(heard)) best = Math.max(best, 0.8);
    // "skellies" for "skeletons".
    if (Math.min(word.length, heard.length) >= 5 && sharedPrefix(word, heard) >= 4) best = Math.max(best, 0.7);
  }
  return best;
}

interface NameMatch {
  score: number;
  total: number;
}

function nameMatch(name: string, question: QuestionWords): NameMatch {
  const nameWords = words(name).filter((word) => word.length >= 3 && !FILLER.has(word));
  if (nameWords.length === 0) return { score: 0, total: 0 };
  const total = nameWords.reduce((sum, word) => sum + wordMatch(word, question), 0);
  const byWord = { score: total / nameWords.length, total };
  const joined = joinedMatch(nameWords.join(""), question);
  return joined > byWord.score ? { score: joined, total: joined * nameWords.length } : byWord;
}

/** The lowest similarity at which a name heard with different spacing counts. */
const JOINED_MATCH = 0.75;

/**
 * How well the name, spaces removed, matches a run of the question's words run
 * together: "ask her gun true blades" for "Askurgan Trueblades". Spelling and
 * sound both count, a sound match a little behind. 0 below `JOINED_MATCH`.
 */
function joinedMatch(name: string, question: QuestionWords): number {
  if (name.length < 6) return 0;
  const target = soundKey(name);
  let best = 0;
  for (const tokens of [question.tokens, question.spoken]) {
    for (let start = 0; start < tokens.length; start++) {
      let run = "";
      for (let end = start; end < tokens.length && run.length < name.length + 4; end++) {
        run += tokens[end];
        if (run.length < name.length * 0.6) continue;
        best = Math.max(best, similarity(name, run), similarity(target, soundKey(run)) * 0.95);
      }
    }
  }
  return best >= JOINED_MATCH ? best : 0;
}

/** Enough of the name was heard: half its words, or two strong ones. */
const heard = (match: NameMatch) => match.total > 0 && (match.score >= 0.5 || match.total >= 1.7);

const better = (a: NameMatch, b: NameMatch) => (a.score !== b.score ? a.score > b.score : a.total > b.total);

function unitMatch(unit: TableUnit, question: QuestionWords): NameMatch {
  const names = [unit.listName, unit.card?.name].filter((name): name is string => Boolean(name));
  let best: NameMatch = { score: 0, total: 0 };
  for (const name of names) {
    const full = nameMatch(name, question);
    if (better(full, best)) best = full;
    // "Infernal Cohort" for "Infernal Cohort with Hashutite Spears", a little behind a full match.
    const base = name.split(/\s+with\s+/i)[0];
    if (base !== name) {
      const short = nameMatch(base, question);
      const scaled = { score: short.score * 0.95, total: short.total };
      if (better(scaled, best)) best = scaled;
    }
  }
  return best;
}

/** Narrows the table to one player's side when the question names them or their faction. */
function seatNamed(units: TableUnit[], tokens: string[]): 1 | 2 | null {
  const seats = new Set<1 | 2>();
  for (const unit of units) {
    const player = unit.player ? words(unit.player)[0] : null;
    if (player && tokens.includes(player)) seats.add(unit.seat);
    const faction = unit.faction ? words(unit.faction).filter((word) => word.length >= 4) : [];
    if (faction.length > 0 && faction.every((word) => tokens.includes(word))) seats.add(unit.seat);
  }
  return seats.size === 1 ? [...seats][0] : null;
}

const identity = (unit: TableUnit) => normalise(unit.card?.name ?? unit.listName);

type Found = { units: TableUnit[] } | { ambiguous: TableUnit[] } | null;

export function findUnits(question: string, table: TableContext): Found {
  const tokens = words(question);
  const seat = seatNamed(table.units, tokens);
  const units = seat ? table.units.filter((unit) => unit.seat === seat) : table.units;
  const nameWords = new Set(
    table.units.flatMap((unit) => [
      ...(unit.player ? words(unit.player) : []),
      ...(seat && unit.faction ? words(unit.faction) : []),
    ]),
  );
  const heardWords = questionWords(tokens.filter((token) => !nameWords.has(token)));

  const scored = units
    .map((unit) => ({ unit, match: unitMatch(unit, heardWords) }))
    .filter((item) => heard(item.match));
  if (scored.length === 0) return null;
  const top = scored.reduce((a, b) => (better(b.match, a.match) ? b : a)).match;
  const close = scored.filter((item) => item.match.score >= top.score - 0.01).map((item) => item.unit);
  const names = new Set(close.map(identity));
  if (names.size === 1) return { units: close };
  // Prefer an exact name if one of the close matches has it.
  const exact = close.filter((unit) => normalise(unit.listName) === heardWords.tokens.join(" "));
  if (exact.length > 0 && new Set(exact.map(identity)).size === 1) return { units: exact };
  return { ambiguous: close };
}

type Figure =
  | "ward" | "keywords" | "banishment" | "control" | "move" | "health"
  | "rend" | "attacks" | "hit" | "wound" | "damage" | "range"
  | "save" | "abilities" | "weapons" | "overview";

/** Which figure the question asks for. Order matters: "ward save" is a ward. */
export function figureAsked(question: string): Figure {
  const q = ` ${normalise(question)} `;
  const rules: [Figure, RegExp][] = [
    ["ward", /\bwards?\b/],
    ["keywords", /\bkeywords?\b/],
    ["banishment", /\bbanish/],
    ["control", /\bcontrol\b|\boc\b/],
    ["move", /\bmove\b|\bmovement\b|\bspeed\b|\bhow far\b/],
    ["health", /\bhealth\b|\bwounds\b/],
    ["rend", /\brend\b/],
    ["attacks", /\battacks?\b/],
    ["hit", /\bhit\b/],
    ["wound", /\bwound\b/],
    ["damage", /\bdamage\b|\bdmg\b/],
    ["range", /\brange\b/],
    ["save", /\bsaves?\b|\barmou?r\b/],
    ["abilities", /\babilit(y|ies)\b|\brules?\b|\bwhat does\b.*\bdo\b/],
    ["weapons", /\bweapons?\b|\bprofiles?\b|\bmelee\b|\branged\b|\bshoot(ing)?\b/],
  ];
  return rules.find(([, pattern]) => pattern.test(q))?.[0] ?? "overview";
}

/** The always-on ward from the WARD (n+) keyword, such as "5+". */
export function keywordWard(card: UnitCardData): string | null {
  for (const keyword of card.keywords) {
    const match = /^ward\s*\((\d)\+\)$/i.exec(keyword.trim());
    if (match) return `${match[1]}+`;
  }
  return null;
}

/** Abilities that can give a ward, each with the sentence that says how. */
function wardAbilities(card: UnitCardData): { name: string; sentence: string }[] {
  return card.abilities.flatMap((ability) => {
    const text = ability.effect ?? "";
    if (!/ward\s*\(\d\+\)/i.test(text)) return [];
    const sentence =
      text.split(/(?<=[.!?])\s+|\n+/).find((part) => /ward\s*\(\d\+\)/i.test(part))?.trim() ?? text.trim();
    return [{ name: ability.name, sentence: sentence.replace(/^[•\-\d\s]+/, "") }];
  });
}

const WEAPON_FIELDS = {
  attacks: ["Attacks", (weapon: UnitWeapon) => weapon.attacks],
  hit: ["Hit", (weapon: UnitWeapon) => weapon.hit],
  wound: ["Wound", (weapon: UnitWeapon) => weapon.wound],
  rend: ["Rend", (weapon: UnitWeapon) => weapon.rend],
  damage: ["Damage", (weapon: UnitWeapon) => weapon.damage],
  range: ["Range", (weapon: UnitWeapon) => weapon.range],
} as const;

const dash = (value: string | null) => value ?? "–";

function weaponLine(weapon: UnitWeapon): string {
  const range = weapon.range ? `, range ${weapon.range}` : "";
  return (
    `${weapon.name} (${weapon.type}${range}): ${dash(weapon.attacks)} attacks, hit ${dash(weapon.hit)}, ` +
    `wound ${dash(weapon.wound)}, rend ${dash(weapon.rend)}, damage ${dash(weapon.damage)}`
  );
}

/** The weapons a question is about: named ones, or ranged or melee, else all. */
function weaponsAsked(card: UnitCardData, question: QuestionWords, raw: string): UnitWeapon[] {
  const named = card.weapons.filter((weapon) => nameMatch(weapon.name, question).score >= 0.5);
  if (named.length > 0) return named;
  const q = ` ${normalise(raw)} `;
  if (/\branged\b|\bshoot(ing)?\b|\bbows?\b|\bguns?\b/.test(q)) return card.weapons.filter((w) => w.type === "ranged");
  if (/\bmelee\b|\bcombat\b/.test(q)) return card.weapons.filter((w) => w.type === "melee");
  return card.weapons;
}

function wardText(label: string, card: UnitCardData): string {
  const ward = keywordWard(card);
  const gained = wardAbilities(card);
  const parts = [ward ? `${label} has Ward (${ward}).` : `${label}'s warscroll gives it no ward of its own.`];
  for (const ability of gained) parts.push(`${ability.name}: ${ability.sentence}`);
  if (!ward) parts.push("Army rules, such as battle traits, aren't in the unit data, so check those too.");
  return parts.join(" ");
}

function answerFor(unit: TableUnit, card: UnitCardData, question: string, label: string): string | null {
  const figure = figureAsked(question);
  const unitWords = new Set(words(`${unit.listName} ${card.name}`));
  const rest = questionWords(words(question).filter((token) => !unitWords.has(token)));
  const stat = (name: string, value: string | null) =>
    value ? `${label}: ${name} ${value}.` : `The unit data has no ${name.toLowerCase()} for ${label}.`;

  const ability = card.abilities.find((item) => nameMatch(item.name, rest).score >= 0.75);
  if (ability && (figure === "abilities" || figure === "overview")) {
    const timing = ability.timing ? ` (${ability.timing})` : "";
    const declare = ability.declare ? ` Declare: ${ability.declare}` : "";
    return `${ability.name}${timing}:${declare} ${ability.effect ?? "No effect text in the unit data."}`.trim();
  }

  switch (figure) {
    case "ward":
      return wardText(label, card);
    case "save":
      return stat("Save", card.stats.save);
    case "move":
      return stat("Move", card.stats.move);
    case "health":
      return stat("Health", card.stats.health);
    case "control":
      return stat("Control", card.stats.control);
    case "banishment":
      return stat("Banishment", card.stats.banishment);
    case "keywords":
      return card.keywords.length > 0 ? `${label} keywords: ${card.keywords.join(", ")}.` : null;
    case "abilities":
      return card.abilities.length > 0
        ? `${label} abilities: ${card.abilities.map((item) => item.name).join(", ")}. Ask about one by name.`
        : null;
    case "weapons": {
      const weapons = weaponsAsked(card, rest, question);
      return weapons.length > 0 ? `${label}: ${weapons.map(weaponLine).join("; ")}.` : null;
    }
    case "attacks":
    case "hit":
    case "wound":
    case "rend":
    case "damage":
    case "range": {
      const [name, read] = WEAPON_FIELDS[figure];
      const weapons = weaponsAsked(card, rest, question).filter((weapon) => figure !== "range" || weapon.type === "ranged");
      if (weapons.length === 0) return null;
      return `${label} ${name.toLowerCase()}: ${weapons.map((weapon) => `${weapon.name} ${dash(read(weapon))}`).join(", ")}.`;
    }
    case "overview": {
      const ward = keywordWard(card);
      const figures = [
        ["Move", card.stats.move],
        ["Health", card.stats.health],
        ["Save", card.stats.save],
        ["Control", card.stats.control],
        ["Ward", ward],
      ].filter((item): item is [string, string] => item[1] !== null);
      return figures.length > 0 ? `${label}: ${figures.map(([name, value]) => `${name} ${value}`).join(", ")}.` : null;
    }
  }
}

const EXAMPLE = "Ask about a unit on the table, such as “What's the save on the Liberators?”";

export function answerQuestion(question: string, table: TableContext): AskAnswer {
  if (!normalise(question)) return { kind: "not_found", text: EXAMPLE, unitKeys: [] };
  const found = findUnits(question, table);
  if (!found) {
    return {
      kind: "not_found",
      text: "I couldn't tell which unit you meant. Try its name as the list writes it.",
      unitKeys: [],
    };
  }
  if ("ambiguous" in found) {
    const options = [...new Map(found.ambiguous.map((unit) => [identity(unit), unit])).values()];
    const named = options.map((unit) => (unit.player ? `${unit.listName} (${unit.player})` : unit.listName));
    return {
      kind: "ambiguous",
      text: `Which unit did you mean: ${named.slice(0, -1).join(", ")} or ${named.at(-1)}?`,
      unitKeys: found.ambiguous.map((unit) => unit.key),
    };
  }

  return answerForUnits(found.units, question);
}

/**
 * Answers about units already chosen (all with the same name), such as one
 * picked by another answerer. The figure still comes from the unit data.
 */
export function answerForUnits(units: TableUnit[], question: string): AskAnswer {
  const [unit] = units;
  const unitKeys = units.map((item) => item.key);
  const seats = new Set(units.map((item) => item.player));
  const label = seats.size === 1 && unit.player ? `${unit.card?.name ?? unit.listName} (${unit.player})` : unit.card?.name ?? unit.listName;
  if (!unit.card) {
    return { kind: "not_found", text: `There's no unit data for ${unit.listName} yet, so I can't answer that.`, unitKeys };
  }
  const text = answerFor(unit, unit.card, question, label);
  return text
    ? { kind: "answer", text, unitKeys }
    : { kind: "not_found", text: `The unit data doesn't say that for ${label}.`, unitKeys };
}

/** Whether an answer found its unit, rather than not hearing one or asking which. */
export const unitHeard = (answer: AskAnswer) => answer.kind !== "ambiguous" && answer.unitKeys.length > 0;

/**
 * Answers from the speech recogniser's guesses, best first: the first guess
 * that finds its unit wins, then the first that narrowed it down, then the
 * best guess's answer.
 */
export function answerQuestions(questions: string[], table: TableContext): AskAnswer {
  const answers = (questions.length > 0 ? questions : [""]).map((question) => answerQuestion(question, table));
  return answers.find(unitHeard) ?? answers.find((answer) => answer.kind === "ambiguous") ?? answers[0];
}

export const rulesAnswerer: Answerer = {
  answer: async (questions, table) => answerQuestions(questions, table),
};
