import { and, count, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "../db/schema";
import type { RawReference } from "./types";

const { battleTacticCards, battleTactics, battleplans, games, handbooks, lists } = schema;

const TIERS = { Affray: "affray", Strike: "strike", Domination: "domination" } as const;

/**
 * Makes the reference tables match the file. Safe to re-run. A plan or card
 * that is gone from the file but still used by a game or list stops the import.
 */
export async function loadReference<T extends PgQueryResultHKT>(
  tx: PgDatabase<T, typeof schema>,
  reference: RawReference,
): Promise<{ planIds: Map<string, number>; cardIds: Map<string, number> }> {
  await tx
    .insert(handbooks)
    .values(
      reference.handbooks.map((h) => ({
        slug: h.id,
        season: h.season,
        name: h.name,
        realmTheme: h.realm_theme,
        legalFrom: h.legal_from,
        legalFromNote: h.legal_from_note,
        battleplanSelection: h.battleplan_selection,
      })),
    )
    .onConflictDoUpdate({
      target: handbooks.season,
      set: {
        slug: sql`excluded.slug`,
        name: sql`excluded.name`,
        realmTheme: sql`excluded.realm_theme`,
        legalFrom: sql`excluded.legal_from`,
        legalFromNote: sql`excluded.legal_from_note`,
        battleplanSelection: sql`excluded.battleplan_selection`,
      },
    });

  const planIds = new Map<string, number>();
  const cardIds = new Map<string, number>();

  for (const handbook of reference.handbooks) {
    const plans = await tx
      .insert(battleplans)
      .values(
        handbook.battleplans.map((plan) => ({
          name: plan.name,
          handbookYear: handbook.season,
          tableNumber: plan.table,
          d6: plan.d6,
          underdogRule: plan.underdog_rule,
        })),
      )
      .onConflictDoUpdate({
        target: [battleplans.name, battleplans.handbookYear],
        set: {
          tableNumber: sql`excluded.table_number`,
          d6: sql`excluded.d6`,
          underdogRule: sql`excluded.underdog_rule`,
        },
      })
      .returning({ id: battleplans.id, name: battleplans.name });
    for (const plan of plans) planIds.set(`${plan.name}|${handbook.season}`, plan.id);

    const stalePlans = await tx
      .select({ id: battleplans.id, name: battleplans.name })
      .from(battleplans)
      .where(
        and(
          eq(battleplans.handbookYear, handbook.season),
          notInArray(battleplans.id, plans.map((plan) => plan.id)),
        ),
      );
    for (const stale of stalePlans) {
      const [{ used }] = await tx
        .select({ used: count() })
        .from(games)
        .where(eq(games.battleplanId, stale.id));
      if (used > 0) {
        throw new Error(
          `Battleplan "${stale.name}" (${handbook.season}) is used by ${used} game(s) but is not in the reference file.`,
        );
      }
      await tx.delete(battleplans).where(eq(battleplans.id, stale.id));
    }

    const cards = await tx
      .insert(battleTacticCards)
      .values(handbook.battle_tactic_cards.map((card) => ({ name: card.name, handbookYear: handbook.season })))
      .onConflictDoUpdate({
        target: [battleTacticCards.name, battleTacticCards.handbookYear],
        set: { name: sql`excluded.name` },
      })
      .returning({ id: battleTacticCards.id, name: battleTacticCards.name });
    for (const card of cards) cardIds.set(`${card.name}|${handbook.season}`, card.id);

    const staleCards = await tx
      .select({ id: battleTacticCards.id, name: battleTacticCards.name })
      .from(battleTacticCards)
      .where(
        and(
          eq(battleTacticCards.handbookYear, handbook.season),
          notInArray(battleTacticCards.id, cards.map((card) => card.id)),
        ),
      );
    for (const stale of staleCards) {
      const usedBy = await tx
        .select({ id: lists.id, card1: lists.tacticCard1Id, card2: lists.tacticCard2Id })
        .from(lists)
        .where(eq(lists.handbookYear, handbook.season));
      const used = usedBy.filter((list) => list.card1 === stale.id || list.card2 === stale.id).length;
      if (used > 0) {
        throw new Error(
          `Tactic card "${stale.name}" (${handbook.season}) is used by ${used} list(s) but is not in the reference file.`,
        );
      }
      await tx.delete(battleTacticCards).where(eq(battleTacticCards.id, stale.id));
    }

    const tacticRows = handbook.battle_tactic_cards.flatMap((card) =>
      card.tactics.map((tactic) => ({
        cardId: cardIds.get(`${card.name}|${handbook.season}`)!,
        tier: TIERS[tactic.tier],
        name: tactic.name,
        condition: tactic.condition_paraphrased,
      })),
    );
    await tx
      .insert(battleTactics)
      .values(tacticRows)
      .onConflictDoUpdate({
        target: [battleTactics.cardId, battleTactics.tier],
        set: { name: sql`excluded.name`, condition: sql`excluded.condition` },
      });
  }

  const seasons = reference.handbooks.map((h) => h.season);
  const staleHandbooks = await tx
    .select({ season: handbooks.season })
    .from(handbooks)
    .where(notInArray(handbooks.season, seasons));
  if (staleHandbooks.length > 0) {
    const names = staleHandbooks.map((h) => h.season);
    const [[{ gameCount }], [{ listCount }]] = await Promise.all([
      tx.select({ gameCount: count() }).from(games).where(inArray(games.handbookYear, names)),
      tx.select({ listCount: count() }).from(lists).where(inArray(lists.handbookYear, names)),
    ]);
    if (gameCount + listCount > 0) {
      throw new Error(`Handbooks ${names.join(", ")} are in use but are not in the reference file.`);
    }
    await tx.delete(battleplans).where(inArray(battleplans.handbookYear, names));
    await tx.delete(battleTacticCards).where(inArray(battleTacticCards.handbookYear, names));
    await tx.delete(handbooks).where(inArray(handbooks.season, names));
  }

  return { planIds, cardIds };
}
