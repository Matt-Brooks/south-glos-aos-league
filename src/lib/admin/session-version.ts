import { revalidateTag, unstable_cache } from "next/cache";
import { withDb } from "@/db";
import { fetchAdminPasswordHash, sessionVersion } from "../admin-password";

const TAG = "admin-session-version";

/**
 * The current admin session version, cached so checking an admin cookie
 * doesn't query the database on every page. Only asked for when a request
 * carries an admin cookie, and cleared when the password changes.
 */
const load = unstable_cache(
  async () => sessionVersion(await withDb((db) => fetchAdminPasswordHash(db))),
  ["admin-session-version", process.env.DATA_CACHE_VERSION ?? "dev"],
  { tags: [TAG] },
);

export const currentSessionVersion = (): Promise<string> => load();

export function refreshSessionVersion(): void {
  revalidateTag(TAG, { expire: 0 });
}
