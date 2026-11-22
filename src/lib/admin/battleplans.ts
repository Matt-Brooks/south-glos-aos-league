import { asc, count, eq } from "drizzle-orm";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { AdminInputError } from "./game-store";

const { auditLog, battleplans, games } = schema;

const MAX_PLAN_NAME = 120;

/** Tidies spacing and phone-style apostrophes so a plan can't be added twice. */
export function normalisePlanName(raw: string): string {
  return raw.replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
}

const planKey = (name: string) => normalisePlanName(name).toLowerCase();

/** Reads one plan per line, dropping blanks and repeats. */
export function parsePlanLines(text: string): string[] {
  const seen = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const name = normalisePlanName(line.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, ""));
    if (name && !seen.has(planKey(name))) seen.set(planKey(name), name);
  }
  return [...seen.values()];
}

export async function addBattleplans(
  db: AppDb,
  params: { year: string; text: string; who: string },
): Promise<{ added: string[]; skipped: string[] }> {
  const { year, text, who } = params;
  const names = parsePlanLines(text);
  if (names.length === 0) throw new AdminInputError(["Enter at least one battleplan."]);
  if (names.some((name) => name.length > MAX_PLAN_NAME)) {
    throw new AdminInputError([`Battleplan names must be ${MAX_PLAN_NAME} characters or fewer.`]);
  }

  return db.transaction(async (tx) => {
    const existing = await tx
      .select({ name: battleplans.name })
      .from(battleplans)
      .where(eq(battleplans.handbookYear, year));
    const known = new Set(existing.map((plan) => planKey(plan.name)));
    const added = names.filter((name) => !known.has(planKey(name)));
    const skipped = names.filter((name) => known.has(planKey(name)));
    if (added.length > 0) {
      await tx.insert(battleplans).values(added.map((name) => ({ name, handbookYear: year })));
      await tx.insert(auditLog).values({
        who,
        action: "add_battleplans",
        entity: `battleplans:${year}`,
        before: null,
        after: { handbookYear: year, added },
      });
    }
    return { added, skipped };
  });
}

/** Removes a mistyped plan. A plan used by any game, even a draft, stays. */
export async function removeBattleplan(
  db: AppDb,
  params: { id: number; who: string },
): Promise<void> {
  await db.transaction(async (tx) => {
    const [plan] = await tx.select().from(battleplans).where(eq(battleplans.id, params.id)).for("update");
    if (!plan) throw new AdminInputError(["That battleplan no longer exists."]);
    const [{ used }] = await tx
      .select({ used: count() })
      .from(games)
      .where(eq(games.battleplanId, plan.id));
    if (used > 0) throw new AdminInputError([`${plan.name} is used by ${used} game(s).`]);
    await tx.delete(battleplans).where(eq(battleplans.id, plan.id));
    await tx.insert(auditLog).values({
      who: params.who,
      action: "remove_battleplan",
      entity: `battleplan:${plan.id}`,
      before: plan,
      after: null,
    });
  });
}

export async function fetchAdminBattleplans(db: AppDb) {
  const [plans, uses] = await Promise.all([
    db.select().from(battleplans).orderBy(asc(battleplans.handbookYear), asc(battleplans.name)),
    db
      .select({ id: games.battleplanId, n: count() })
      .from(games)
      .groupBy(games.battleplanId),
  ]);
  const counts = new Map(uses.map((use) => [use.id, use.n]));
  return plans.map((plan) => ({ ...plan, games: counts.get(plan.id) ?? 0 }));
}
