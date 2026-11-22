import { describe, expect, it } from "vitest";
import type { GameView, SeatView } from "../games";
import { FACTION_COLOURS } from "./factions";
import { playerColours } from "./players";

const seat = (player: string, faction: string | null) => ({ player, faction }) as SeatView;
const game = (a: SeatView, b: SeatView, mode: GameView["mode"] = "standard") =>
  ({ mode, seats: [a, b] }) as GameView;

describe("playerColours", () => {
  it("uses each player's most-played faction", () => {
    const colours = playerColours("aos", [
      game(seat("Matt", "Skaven"), seat("Kurt", "Sons of Behemat")),
      game(seat("Matt", "Skaven"), seat("Kurt", "Sons of Behemat")),
      game(seat("Matt", "Seraphon"), seat("Kurt", "Ironjawz")),
    ]);
    expect(colours.Matt).toBe(FACTION_COLOURS.Skaven);
    expect(colours.Kurt).toBe(FACTION_COLOURS["Sons of Behemat"]);
  });

  it("keeps players distinct when they share a faction", () => {
    const colours = playerColours("aos", [
      game(seat("Matt", "Skaven"), seat("Kurt", "Skaven")),
      game(seat("Matt", "Skaven"), seat("Ben", null)),
    ]);
    expect(new Set(Object.values(colours)).size).toBe(3);
    expect(colours.Matt).toBe(FACTION_COLOURS.Skaven);
  });

  it("only looks at the selected game", () => {
    const colours = playerColours("aos", [
      game(seat("Matt", "Skaven"), seat("Kurt", "Ironjawz")),
      game(seat("Ben", "Seraphon"), seat("Matt", "Seraphon"), "spearhead"),
    ]);
    expect(Object.keys(colours).sort()).toEqual(["Kurt", "Matt"]);
  });
});
