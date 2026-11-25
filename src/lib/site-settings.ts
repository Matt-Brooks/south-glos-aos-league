import { and, count, eq } from "drizzle-orm";
import type { AppDb } from "../db";
import * as schema from "../db/schema";
import { modeOf } from "./game-scope";
import { isPublicGame } from "./games";
import {
  DEFAULT_POINTS_SETTING,
  FULL_POINTS_LEVEL,
  POINTS_SETTING_KEY,
  parsePointsSetting,
  settingToScope,
  type PointsScope,
  type PointsSetting,
} from "./points-scope";

const { auditLog, games, siteSettings } = schema;

/** The stored default, or 'all' when it has never been set. */
export async function fetchPointsSetting(db: AppDb): Promise<PointsSetting> {
  const [row] = await db
    .select({ value: siteSettings.value })
    .from(siteSettings)
    .where(eq(siteSettings.key, POINTS_SETTING_KEY));
  return parsePointsSetting(row?.value) ?? DEFAULT_POINTS_SETTING;
}

/** The scope stats use when the URL doesn't choose one. */
export async function fetchDefaultPointsScope(db: AppDb): Promise<PointsScope> {
  return settingToScope(await fetchPointsSetting(db));
}

/** Changes the default and records it in the audit log. */
export async function savePointsSetting(
  db: AppDb,
  value: PointsSetting,
  who: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    const before = await fetchPointsSetting(tx as unknown as AppDb);
    if (before === value) return;
    await tx
      .insert(siteSettings)
      .values({ key: POINTS_SETTING_KEY, value })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: { value, updatedAt: new Date() },
      });
    await tx.insert(auditLog).values({
      who,
      action: "update_setting",
      entity: `setting:${POINTS_SETTING_KEY}`,
      before: { value: before },
      after: { value },
    });
  });
}

/** Confirmed, undeleted Age of Sigmar games played at 2000 points. */
export async function countFullPointsGames(db: AppDb): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(games)
    .where(
      and(
        isPublicGame,
        eq(games.mode, modeOf("aos")),
        eq(games.pointsLevel, FULL_POINTS_LEVEL),
      ),
    );
  return row?.n ?? 0;
}
