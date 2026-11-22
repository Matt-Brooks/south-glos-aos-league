import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DataNotes, FirstPlayerMatch, ListMatch, PlanMatch } from "@/components/matches";
import { SampleSize } from "@/components/sample-size";
import type { Confidence } from "../import/types";
import { lowConfidenceNotes } from "./confidence";
import { buildRecap } from "./fun/recap";
import { applyGameFilters, parseGameFilters } from "./game-filters";
import type { GameView, SeatView } from "./games";

const seat = (over: Partial<SeatView> = {}): SeatView => ({
  playerId: 1,
  player: "Matt",
  faction: "Skaven",
  score: 50,
  isWinner: true,
  isFirst: true,
  listId: 1,
  listName: "Rat List",
  listPoints: 1000,
  battleFormation: null,
  listMatchConfidence: "High",
  listMatchNotes: "secret parser note",
  rulesSource: "battletome",
  rulesSourceBasis: null,
  release: null,
  ...over,
});

const game = (over: Partial<GameView> = {}): GameView => ({
  id: 1,
  gameNumber: 1,
  playedOn: "2026-01-01",
  recordedOn: null,
  mode: "standard",
  pointsLevel: 1000,
  handbookYear: "2025-26",
  battleplan: "Roiling Roots",
  battleplanMatchConfidence: "High",
  battleplanMatchNotes: "secret plan note",
  firstPlayer: "Matt",
  firstPlayerSource: "Chat (inferred)",
  notes: "secret game note",
  roundScoresSource: null,
  roundScoresNotes: null,
  hasRounds: false,
  hasRoundSplit: false,
  seats: [seat(), seat({ playerId: 2, player: "Kurt", isWinner: false, isFirst: false })],
  ...over,
});

const html = (node: React.ReactElement) => renderToStaticMarkup(node);
const FORBIDDEN = /confidence|Possibly|inferred|secret|\bHigh\b|\bMedium\b/i;

describe("public match display", () => {
  it.each<Confidence>(["High", "Medium"])("shows nothing extra for a %s match", (confidence) => {
    const list = seat({ listMatchConfidence: confidence });
    const plan = game({ battleplanMatchConfidence: confidence });
    for (const output of [
      html(<ListMatch seat={list} admin={false} flagLow />),
      html(<PlanMatch game={plan} admin={false} flagLow />),
      html(<FirstPlayerMatch game={plan} admin={false} />),
    ]) {
      expect(output).not.toMatch(FORBIDDEN);
      expect(output).not.toContain("Unconfirmed");
    }
  });

  it("flags a Low list and plan only where asked to", () => {
    const list = seat({ listMatchConfidence: "Low" });
    const plan = game({ battleplanMatchConfidence: "Low" });
    expect(html(<ListMatch seat={list} admin={false} flagLow />)).toContain("Unconfirmed");
    expect(html(<PlanMatch game={plan} admin={false} flagLow />)).toContain("Unconfirmed");
    expect(html(<ListMatch seat={list} admin={false} />)).not.toContain("Unconfirmed");
    expect(html(<PlanMatch game={plan} admin={false} />)).not.toContain("Unconfirmed");
    expect(html(<ListMatch seat={list} admin={false} flagLow />)).not.toMatch(FORBIDDEN);
  });

  it("says plainly when no list is recorded", () => {
    const missing = seat({ listId: null, listName: null, listMatchConfidence: "None" });
    const output = html(<ListMatch seat={missing} admin={false} flagLow />);
    expect(output).toContain("No list recorded");
    expect(output).not.toContain("Unconfirmed");
    expect(output).not.toMatch(FORBIDDEN);
  });

  it("gives admins the labels, notes and hedging", () => {
    const list = seat({ listMatchConfidence: "Medium" });
    const output = html(<ListMatch seat={list} admin />);
    expect(output).toContain("Medium");
    expect(output).toContain("Possibly");
    expect(output).toContain("secret parser note");
    const first = html(<FirstPlayerMatch game={game()} admin />);
    expect(first).toContain("Chat (inferred)");
  });
});

describe("data notes", () => {
  it("covers only Low matches and never includes the raw note", () => {
    expect(lowConfidenceNotes(game())).toEqual([]);
    expect(lowConfidenceNotes(game({ battleplanMatchConfidence: "Medium" }))).toEqual([]);
    const notes = lowConfidenceNotes(
      game({
        battleplanMatchConfidence: "Low",
        seats: [seat({ listMatchConfidence: "Low" }), seat({ player: "Kurt" })],
      }),
    );
    expect(notes.map((item) => item.subject)).toEqual(["Battleplan", "Matt's list"]);
    expect(JSON.stringify(notes)).not.toMatch(FORBIDDEN);
  });

  it("renders nothing when there are no notes", () => {
    expect(html(<DataNotes notes={[]} />)).toBe("");
    expect(html(<DataNotes notes={[{ subject: "Battleplan", note: "May differ." }]} />)).toContain("Data notes");
  });
});

describe("counts", () => {
  it("shows counts with no warning at any size", () => {
    for (const n of [0, 1, 4, 5, 20]) {
      for (const output of [html(<SampleSize n={n} />), html(<SampleSize n={n} compact />)]) {
        expect(output).not.toMatch(/low sample|data-low-sample|⚠|yellow|title=/i);
      }
    }
    expect(html(<SampleSize n={5} />)).toContain("5 games");
    expect(html(<SampleSize n={1} />)).toContain("1 game<");
    expect(html(<SampleSize n={2} unit="list" />)).toContain("2 lists");
    expect(html(<SampleSize n={3} compact />)).toContain("n=3");
  });
});

describe("hidden details stay hidden", () => {
  it("doesn't let public search match notes, but admin search can", () => {
    const games = [game()];
    const search = (q: string, admin: boolean) =>
      applyGameFilters("aos", games, parseGameFilters({ q }), new Map(), admin).length;
    for (const q of ["secret", "parser", "plan note"]) {
      expect(search(q, false), q).toBe(0);
      expect(search(q, true), q).toBe(1);
    }
    expect(search("rat list", false)).toBe(1);
  });

  it("keeps confidence off the public recap image", () => {
    for (const confidence of ["High", "Medium", "Low"] as const) {
      const recap = buildRecap(game({ battleplanMatchConfidence: confidence }), []);
      expect(recap.plan).toBe("Roiling Roots");
    }
    expect(buildRecap(game({ battleplan: null, battleplanMatchConfidence: "None" }), []).plan).toBe(
      "Battleplan unknown",
    );
  });
});
