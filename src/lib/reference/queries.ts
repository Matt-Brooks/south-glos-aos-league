import type { LeagueGame } from "../game-scope";
import { asc, eq, inArray } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import referenceFile from "../../../data/gh_battleplans_and_tactics.json";
import * as schema from "../../db/schema";
import type { ReferenceOptions } from "./resolve";

const { battleTacticCards, battleTactics, battleplans, handbooks, lists } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const REFERENCE_ALIASES: ReferenceOptions["aliases"] = referenceFile.aliases;

/** Everything the admin dropdowns and server-side checks need. */
export async function fetchReferenceOptions(db: Db): Promise<ReferenceOptions> {
  const handbookRows = await db
    .select({ season: handbooks.season, name: handbooks.name, legalFrom: handbooks.legalFrom })
    .from(handbooks)
    .orderBy(asc(handbooks.legalFrom));
  const planRows = await db
    .select({
      id: battleplans.id,
      handbookYear: battleplans.handbookYear,
      name: battleplans.name,
      tableNumber: battleplans.tableNumber,
      d6: battleplans.d6,
    })
    .from(battleplans)
    .orderBy(asc(battleplans.tableNumber), asc(battleplans.d6));
  const cardRows = await db
    .select({
      id: battleTacticCards.id,
      handbookYear: battleTacticCards.handbookYear,
      name: battleTacticCards.name,
    })
    .from(battleTacticCards)
    .orderBy(asc(battleTacticCards.name));
  return {
    handbooks: handbookRows,
    battleplans: planRows,
    cards: cardRows,
    aliases: REFERENCE_ALIASES,
  };
}

export interface TacticCardView {
  id: number;
  name: string;
  tactics: { tier: "affray" | "strike" | "domination"; name: string; condition: string }[];
}

const TIER_ORDER = { affray: 0, strike: 1, domination: 2 };

/** Cards by id, each with its three tactics in tier order. */
export async function fetchCardViews(db: Db, cardIds: number[]): Promise<Map<number, TacticCardView>> {
  if (cardIds.length === 0) return new Map();
  const tactics = await db
    .select({
      cardId: battleTacticCards.id,
      cardName: battleTacticCards.name,
      tier: battleTactics.tier,
      name: battleTactics.name,
      condition: battleTactics.condition,
    })
    .from(battleTacticCards)
    .innerJoin(battleTactics, eq(battleTactics.cardId, battleTacticCards.id))
    .where(inArray(battleTacticCards.id, cardIds));
  return new Map(
    [...new Set(cardIds)].map((id) => {
      const own = tactics.filter((row) => row.cardId === id);
      return [
        id,
        {
          id,
          name: own[0]?.cardName ?? "Unknown card",
          tactics: own
            .map(({ tier, name, condition }) => ({ tier, name, condition }))
            .sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier]),
        },
      ];
    }),
  );
}

/** Each list's chosen cards with their three tactics. */
export async function fetchListCards(
  db: Db,
  listIds: number[],
): Promise<Map<number, TacticCardView[]>> {
  if (listIds.length === 0) return new Map();
  const rows = await db
    .select({ id: lists.id, card1: lists.tacticCard1Id, card2: lists.tacticCard2Id })
    .from(lists)
    .where(inArray(lists.id, listIds));
  const cardIds = rows.flatMap((row) => [row.card1, row.card2]).filter((id): id is number => id !== null);
  if (cardIds.length === 0) return new Map();
  const views = await fetchCardViews(db, cardIds);
  const view = (id: number): TacticCardView => views.get(id)!;
  return new Map(
    rows.flatMap((row) =>
      row.card1 === null || row.card2 === null
        ? []
        : [[row.id, [view(row.card1), view(row.card2)]] as const],
    ),
  );
}

/** Card names per list, for usage statistics. */
export async function fetchListCardNames(
  db: Db,
  game: LeagueGame,
): Promise<Map<number, string[]>> {
  // Lists and battle tactic cards belong to Age of Sigmar games only.
  if (game !== "aos") return new Map();
  const rows = await db
    .select({ id: lists.id, card1: lists.tacticCard1Id, card2: lists.tacticCard2Id })
    .from(lists);
  const cards = await db
    .select({ id: battleTacticCards.id, name: battleTacticCards.name })
    .from(battleTacticCards);
  const names = new Map(cards.map((card) => [card.id, card.name]));
  return new Map(
    rows.flatMap((row) =>
      row.card1 === null || row.card2 === null
        ? []
        : [[row.id, [names.get(row.card1)!, names.get(row.card2)!]] as const],
    ),
  );
}
