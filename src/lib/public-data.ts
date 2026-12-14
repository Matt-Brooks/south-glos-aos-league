import { revalidateTag, unstable_cache } from "next/cache";
import { cache } from "react";
import { withDb, type AppDb } from "@/db";
import { fetchArmyLists } from "./armies/data";
import { decodeFromCache, encodeForCache } from "./cache-codec";
import {
  fetchAllRounds,
  fetchAllTacticsScored,
  fetchArmies,
  fetchFirstSeen,
  fetchGameById,
  fetchGameDetail,
  fetchGames,
  fetchListSearchText,
} from "./games";
import { fetchActivePlannedGames } from "./planned/store";
import { fetchPublicPlannedGame } from "./public-api/queries";
import { fetchListCardNames } from "./reference/queries";
import { fetchDefaultPointsScope } from "./site-settings";
import { fetchUnitCard, fetchUnitIndex } from "./unit-data/queries";

/**
 * The public pages' data, cached so most visits don't touch the database.
 *
 * The league only changes when an admin saves something, so every cached
 * result carries one tag and every admin write clears it (`refreshPublicData`).
 * Each build gets its own cache, because the data's shape can change with the
 * code. The hour-long expiry only matters for changes made outside the site,
 * such as `pnpm seed` against live. /admin has a button to clear it sooner.
 *
 * Only data is cached, never the page, so `isAdmin` checks and what admins see
 * still happen per request. Admin pages read the database directly.
 */
export const PUBLIC_DATA_TAG = "league-data";
const EXPIRE_SECONDS = 60 * 60;
const VERSION = process.env.DATA_CACHE_VERSION ?? "dev";

function cached<A extends unknown[], R>(name: string, query: (db: AppDb, ...args: A) => Promise<R>) {
  const load = unstable_cache(
    async (...args: A) => encodeForCache(await withDb((db) => query(db, ...args))),
    ["public-data", VERSION, name],
    { tags: [PUBLIC_DATA_TAG], revalidate: EXPIRE_SECONDS },
  );
  // React's cache shares one result between everything that asks during a request.
  return cache(async (...args: A): Promise<R> => decodeFromCache<R>(await load(...args)));
}

/** Clears every cached result so the next request reads the database. Call after any write. */
export function refreshPublicData(): void {
  revalidateTag(PUBLIC_DATA_TAG, { expire: 0 });
}

/** Sorted and de-duplicated, so the same lists share one cache entry. */
const ids = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);

const armies = cached("armies", fetchArmies);
const firstSeen = cached("first-seen", fetchFirstSeen);

export const publicData = {
  games: cached("games", fetchGames),
  gameById: cached("game-by-id", fetchGameById),
  gameDetail: cached("game-detail", fetchGameDetail),
  armyLists: cached("army-lists", fetchArmyLists),
  rounds: cached("rounds", fetchAllRounds),
  tacticsScored: cached("tactics-scored", fetchAllTacticsScored),
  listCardNames: cached("list-card-names", fetchListCardNames),
  listSearchText: cached("list-search-text", fetchListSearchText),
  defaultPoints: cached("default-points", fetchDefaultPointsScope),
  unitIndex: cached("unit-index", fetchUnitIndex),
  unitCard: cached("unit-card", fetchUnitCard),
  /** Summaries only, never a list: date, points, locked players and status. */
  plannedGames: cached("planned-games", fetchActivePlannedGames),
  /** The active planned game for the public API, through the reveal gate: no list until both are locked. */
  publicPlannedGame: cached("public-planned-game", fetchPublicPlannedGame),
  armies: (listIds: number[]) => armies(ids(listIds)),
  firstSeen: (listIds: number[]) => firstSeen(ids(listIds)),
};
