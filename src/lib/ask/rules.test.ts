import { describe, expect, it } from "vitest";
import type { UnitCardData } from "../unit-data/queries";
import { answerQuestion, answerQuestions, figureAsked, keywordWard, normalise, soundKey } from "./rules";
import type { TableContext, TableUnit } from "./types";

let nextId = 1;
function card(name: string, over: Partial<UnitCardData> = {}): UnitCardData {
  return {
    id: nextId++,
    name,
    faction: "Test",
    stats: { move: '4"', health: "1", save: "5+", control: "1", banishment: null },
    weapons: [
      { name: "Grave-blades", type: "melee", range: null, attacks: "2", hit: "4+", wound: "4+", rend: null, damage: "1", ability: null },
    ],
    abilities: [],
    keywords: ["INFANTRY"],
    ...over,
  };
}

function unit(key: string, seat: 1 | 2, listName: string, data: UnitCardData | null, player = seat === 1 ? "Matt" : "Thom"): TableUnit {
  return {
    key,
    seat,
    player,
    faction: seat === 1 ? "Soulblight Gravelords" : "Stormcast Eternals",
    listName,
    reinforced: false,
    card: data,
  };
}

const skeletons = card("Deathrattle Skeletons", {
  abilities: [
    {
      name: "Skeletal Legion",
      type: "Passive",
      timing: null,
      cost: null,
      declare: null,
      effect: "Each time this unit is targeted, roll a dice. If any models are slain by this ability, this unit has Ward (5+) for the rest of the turn.",
      keywords: null,
    },
  ],
});
const vampire = card("Vampire Lord on Nightmare Steed", {
  stats: { move: '12"', health: "7", save: "3+", control: "2", banishment: null },
  keywords: ["HERO", "CAVALRY", "WARD (6+)"],
  weapons: [
    { name: "Deathly Lance", type: "melee", range: null, attacks: "4", hit: "3+", wound: "3+", rend: "1", damage: "2", ability: "Charge (+1 Damage)" },
    { name: "Nightmare's Hooves", type: "melee", range: null, attacks: "3", hit: "4+", wound: "3+", rend: null, damage: "1", ability: "Companion" },
  ],
  abilities: [
    { name: "The Hunger", type: "Passive", timing: "End of Any Turn", cost: null, declare: null, effect: "Heal (2) this unit.", keywords: null },
  ],
});
const liberators = card("Liberators", {
  stats: { move: '5"', health: "2", save: "3+", control: "1", banishment: null },
  weapons: [
    { name: "Warblade", type: "melee", range: null, attacks: "2", hit: "3+", wound: "3+", rend: "1", damage: "1", ability: null },
  ],
});
const judicators = card("Judicators", {
  weapons: [
    { name: "Boltstorm Crossbow", type: "ranged", range: '18"', attacks: "3", hit: "3+", wound: "4+", rend: null, damage: "1", ability: null },
    { name: "Gladius", type: "melee", range: null, attacks: "2", hit: "3+", wound: "4+", rend: null, damage: "1", ability: null },
  ],
});
const cohortSpears = card("Infernal Cohort with Hashutite Spears");
const cohortBlades = card("Infernal Cohort with Castellan's Blades");

const table: TableContext = {
  units: [
    unit("1-0", 1, "Vampire Lord on Nightmare Steed", vampire),
    unit("1-1", 1, "Deathrattle Skeletons", skeletons),
    unit("1-2", 1, "Deathrattle Skeletons", skeletons),
    unit("1-3", 1, "Grave Guard", null),
    unit("2-0", 2, "Liberators", liberators),
    unit("2-1", 2, "Judicators", judicators),
  ],
};

const ask = (question: string, context = table) => answerQuestion(question, context);

describe("normalise", () => {
  it("drops possessives, case and punctuation", () => {
    expect(normalise("What's Thom's Liberators' save?")).toBe("what thom liberators save");
  });
});

describe("figureAsked", () => {
  it.each([
    ["what's the ward save on the skeletons", "ward"],
    ["what is the save on the liberators", "save"],
    ["how far do skeletons move", "move"],
    ["how many wounds do liberators have", "health"],
    ["what does the lance wound on", "wound"],
    ["what's the rend on the lance", "rend"],
    ["vampire lord keywords", "keywords"],
    ["judicators shooting", "weapons"],
    ["what are the abilities on the vampire lord", "abilities"],
    ["liberators", "overview"],
  ])("%s → %s", (question, figure) => {
    expect(figureAsked(question)).toBe(figure);
  });
});

describe("finding the unit", () => {
  it("copes with mis-heard names", () => {
    const answer = ask("what's the ward save on the unit of death rattle skellies");
    expect(answer.kind).toBe("answer");
    expect(answer.unitKeys).toEqual(["1-1", "1-2"]);
  });

  describe("names speech recognition spells as ordinary words", () => {
    const army: TableContext = {
      units: [
        unit("1-0", 1, "Askurgan Trueblades", card("Askurgan Trueblades")),
        unit("1-1", 1, "Vengorian Lord", card("Vengorian Lord")),
        unit("1-2", 1, "Dire Wolves", card("Dire Wolves")),
        unit("2-0", 2, "Liberators", liberators),
        unit("2-1", 2, "Judicators", judicators),
      ],
    };
    it.each([
      ["what's the save on the ask her gun true blades", "1-0"],
      ["how far do ask organ trueblades move", "1-0"],
      ["what's the health of the veng orian lord", "1-1"],
      ["what's the save on the vengeance lord", "1-1"],
      ["how far do the dire walves move", "1-2"],
      ["what's the control of the liber rate ears", "2-0"],
    ])("%s", (question, key) => {
      expect(answerQuestion(question, army)).toMatchObject({ kind: "answer", unitKeys: [key] });
    });

    it("still finds nothing in unrelated words", () => {
      expect(answerQuestion("what's the save on the gargant", army)).toMatchObject({ kind: "not_found", unitKeys: [] });
      expect(answerQuestion("is it my turn now", army)).toMatchObject({ kind: "not_found", unitKeys: [] });
    });

    it("tries each guess in turn, keeping the first that finds a unit", () => {
      const answer = answerQuestions(["what's the save on the gargant", "what's the save on the dire wolves"], army);
      expect(answer).toMatchObject({ kind: "answer", unitKeys: ["1-2"] });
      expect(answerQuestions(["what's the save on the gargant"], army)).toMatchObject({ kind: "not_found" });
    });

    it("spells similar sounds alike", () => {
      expect(soundKey("askurgan")).toBe(soundKey("askergun"));
      expect(soundKey("phalanx")).toBe(soundKey("falanks"));
    });
  });

  it("matches part of a long name", () => {
    expect(ask("what's the save on the vampire lord")).toMatchObject({
      kind: "answer",
      text: "Vampire Lord on Nightmare Steed (Matt): Save 3+.",
      unitKeys: ["1-0"],
    });
  });

  it("says when it can't tell which unit", () => {
    expect(ask("what's the save on the gargant")).toMatchObject({ kind: "not_found", unitKeys: [] });
    expect(ask("")).toMatchObject({ kind: "not_found" });
  });

  it("asks which unit when two loadouts match equally", () => {
    const cohorts: TableContext = {
      units: [unit("1-0", 1, cohortSpears.name, cohortSpears), unit("2-0", 2, cohortBlades.name, cohortBlades)],
    };
    const answer = ask("save on the infernal cohort", cohorts);
    expect(answer.kind).toBe("ambiguous");
    expect(answer.text).toContain("Infernal Cohort with Hashutite Spears (Matt)");
    expect(answer.text).toContain("Infernal Cohort with Castellan's Blades (Thom)");
    // A loadout named in full wins.
    expect(ask("save on the infernal cohort with hashutite spears", cohorts)).toMatchObject({ kind: "answer", unitKeys: ["1-0"] });
  });

  it("narrows to a player's side when the question names them", () => {
    const mirror: TableContext = {
      units: [unit("1-0", 1, "Liberators", liberators), unit("2-0", 2, "Liberators", liberators)],
    };
    expect(ask("what's the save on thom's liberators", mirror)).toMatchObject({
      kind: "answer",
      text: "Liberators (Thom): Save 3+.",
      unitKeys: ["2-0"],
    });
    // Without a name, the same unit on both sides gives one answer for both.
    expect(ask("what's the save on the liberators", mirror)).toMatchObject({ kind: "answer", unitKeys: ["1-0", "2-0"] });
  });

  it("never guesses for a unit with no data", () => {
    expect(ask("what's the save on the grave guard")).toMatchObject({
      kind: "not_found",
      text: "There's no unit data for Grave Guard yet, so I can't answer that.",
      unitKeys: ["1-3"],
    });
  });
});

describe("wards", () => {
  it("reads the ward keyword", () => {
    expect(keywordWard(vampire)).toBe("6+");
    expect(ask("ward on the vampire lord").text).toBe("Vampire Lord on Nightmare Steed (Matt) has Ward (6+).");
  });

  it("quotes a conditional ward with its condition, never as always on", () => {
    const { text } = ask("what's the ward save on the deathrattle skeletons");
    expect(text).toContain("warscroll gives it no ward of its own");
    expect(text).toContain("Skeletal Legion: If any models are slain by this ability, this unit has Ward (5+) for the rest of the turn.");
    expect(text).toContain("battle traits");
  });

  it("says when there's no ward at all", () => {
    const { text, kind } = ask("does liberators have a ward");
    expect(kind).toBe("answer");
    expect(text).toContain("Liberators (Thom)'s warscroll gives it no ward of its own.");
    expect(text).not.toContain("Ward (");
  });
});

describe("figures", () => {
  it("answers each stat", () => {
    expect(ask("how far does the vampire lord move").text).toBe('Vampire Lord on Nightmare Steed (Matt): Move 12".');
    expect(ask("liberators health").text).toBe("Liberators (Thom): Health 2.");
    expect(ask("liberators control").text).toBe("Liberators (Thom): Control 1.");
    expect(ask("liberators banishment")).toMatchObject({ kind: "answer", text: "The unit data has no banishment for Liberators (Thom)." });
    expect(ask("vampire lord keywords").text).toBe("Vampire Lord on Nightmare Steed (Matt) keywords: HERO, CAVALRY, WARD (6+).");
  });

  it("gives an overview when no figure is named", () => {
    expect(ask("vampire lord").text).toBe('Vampire Lord on Nightmare Steed (Matt): Move 12", Health 7, Save 3+, Control 2, Ward 6+.');
  });

  it("answers weapon fields, for a named weapon when given", () => {
    expect(ask("what's the rend on the vampire lord's lance").text).toBe("Vampire Lord on Nightmare Steed (Matt) rend: Deathly Lance 1.");
    expect(ask("vampire lord attacks").text).toBe("Vampire Lord on Nightmare Steed (Matt) attacks: Deathly Lance 4, Nightmare's Hooves 3.");
    expect(ask("judicators range").text).toBe('Judicators (Thom) range: Boltstorm Crossbow 18".');
    expect(ask("judicators shooting").text).toBe('Judicators (Thom): Boltstorm Crossbow (ranged, range 18"): 3 attacks, hit 3+, wound 4+, rend –, damage 1.');
  });

  it("answers abilities by name, or lists them", () => {
    expect(ask("what does the hunger do on the vampire lord").text).toBe("The Hunger (End of Any Turn): Heal (2) this unit.");
    expect(ask("vampire lord abilities").text).toBe("Vampire Lord on Nightmare Steed (Matt) abilities: The Hunger. Ask about one by name.");
  });
});
