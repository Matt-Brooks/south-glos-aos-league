import { describe, expect, it, vi } from "vitest";
import type { UnitCardData } from "../unit-data/queries";
import { claudeAnswerer, type UnitResolver } from "./claude";
import type { TableContext, TableUnit } from "./types";

function card(name: string, save: string): UnitCardData {
  return {
    id: name.length,
    name,
    faction: "Test",
    stats: { move: '5"', health: "2", save, control: "1", banishment: null },
    weapons: [],
    abilities: [],
    keywords: ["INFANTRY"],
  };
}

const unit = (key: string, seat: 1 | 2, name: string, save: string): TableUnit => ({
  key,
  seat,
  player: seat === 1 ? "Matt" : "Thom",
  faction: seat === 1 ? "Helsmiths of Hashut" : "Stormcast Eternals",
  listName: name,
  reinforced: false,
  card: card(name, save),
});

const table: TableContext = {
  units: [unit("1-0", 1, "Anvilgard Loyalists", "4+"), unit("1-1", 1, "Hobgrot Slittas", "6+"), unit("2-0", 2, "Liberators", "3+")],
};

const answerWith = (resolve: UnitResolver) => claudeAnswerer(resolve);

describe("Claude picks the unit only when the rules can't", () => {
  it("leaves answers the rules can give alone", async () => {
    const resolve = vi.fn<UnitResolver>(async () => "1-0");
    const answer = await answerWith(resolve).answer(["what's the save on the liberators"], table);
    expect(answer).toMatchObject({ kind: "answer", unitKeys: ["2-0"], text: "Liberators (Thom): Save 3+." });
    expect(resolve).not.toHaveBeenCalled();
  });

  it("answers from the unit data of the unit Claude picks", async () => {
    const resolve = vi.fn<UnitResolver>(async () => "1-1");
    const answer = await answerWith(resolve).answer(["what's the save on the little stabby goblins", "what's the save on the stabby lads"], table);
    expect(resolve).toHaveBeenCalledWith(["what's the save on the little stabby goblins", "what's the save on the stabby lads"], table);
    expect(answer).toMatchObject({ kind: "answer", unitKeys: ["1-1"], text: "Hobgrot Slittas (Matt): Save 6+." });
  });

  it("keeps the rules' answer when Claude is unsure, names a unit not on the table, or fails", async () => {
    const question = ["what's the save on the gargant"];
    for (const resolve of [async () => null, async () => "9-9", async () => Promise.reject(new Error("timeout"))] as UnitResolver[]) {
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      expect(await answerWith(resolve).answer(question, table)).toMatchObject({ kind: "not_found", unitKeys: [] });
      // A failure is logged without the question.
      for (const call of errors.mock.calls) expect(JSON.stringify(call)).not.toContain("gargant");
      errors.mockRestore();
    }
  });

  it("doesn't ask Claude about an empty question", async () => {
    const resolve = vi.fn<UnitResolver>(async () => "1-0");
    expect(await answerWith(resolve).answer(["  "], table)).toMatchObject({ kind: "not_found" });
    expect(resolve).not.toHaveBeenCalled();
  });
});
