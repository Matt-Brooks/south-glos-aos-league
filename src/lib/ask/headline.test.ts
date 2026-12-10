import { describe, expect, it } from "vitest";
import type { UnitCardData } from "../unit-data/queries";
import { headlineStats } from "./headline";

function card(over: Partial<UnitCardData> = {}): UnitCardData {
  return {
    id: 1,
    name: "Deathrattle Skeletons",
    faction: "Soulblight Gravelords",
    stats: { move: '4"', health: "1", save: "5+", control: "1", banishment: null },
    weapons: [],
    abilities: [],
    keywords: ["INFANTRY"],
    ...over,
  };
}

describe("headlineStats", () => {
  it("gives move, health, save and control in that order", () => {
    expect(headlineStats(card())).toEqual([
      { label: "Move", value: '4"' },
      { label: "Health", value: "1" },
      { label: "Save", value: "5+" },
      { label: "Control", value: "1" },
    ]);
  });

  it("adds ward from the WARD keyword", () => {
    const stats = headlineStats(card({ keywords: ["HERO", "WARD (6+)"] }));
    expect(stats).toHaveLength(5);
    expect(stats[4]).toEqual({ label: "Ward", value: "6+" });
  });

  it("shows a dash for a missing figure and leaves banishment out", () => {
    const stats = headlineStats(
      card({ stats: { move: null, health: "12", save: "4+", control: null, banishment: "7+" } }),
    );
    expect(stats.map((stat) => stat.value)).toEqual(["–", "12", "4+", "–"]);
  });
});
