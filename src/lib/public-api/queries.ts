import type { AppDb } from "@/db";
import { fetchActivePlannedGames, fetchPlannedGame } from "../planned/store";
import { plannedGameView, type PlannedGameView } from "../planned/view";
import { fetchReferenceOptions } from "../reference/queries";

export interface PublicPlannedGame {
  view: PlannedGameView;
  /** Tactic card names by id, for the revealed lists. */
  cardNames: Record<number, string>;
}

/**
 * The planned game as anyone without a seat cookie sees it. plannedGameView
 * drops every list, faction and card until both seats are locked, so nothing
 * secret is ever cached or served.
 */
export async function fetchPublicPlannedGame(db: AppDb): Promise<PublicPlannedGame | null> {
  const [active] = await fetchActivePlannedGames(db);
  if (!active) return null;
  const row = await fetchPlannedGame(db, active.id);
  if (!row) return null;
  const view = plannedGameView(row, new Map());
  if (!view.revealed) return { view, cardNames: {} };
  const reference = await fetchReferenceOptions(db);
  const wanted = new Set(view.seats.flatMap((seat) => seat.revealed?.cardIds ?? []));
  return {
    view,
    cardNames: Object.fromEntries(reference.cards.filter((card) => wanted.has(card.id)).map((card) => [card.id, card.name])),
  };
}
