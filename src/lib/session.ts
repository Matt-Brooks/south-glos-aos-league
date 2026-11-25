import { cookies } from "next/headers";
import { currentSessionVersion } from "./admin/session-version";
import { SESSION_COOKIE, verifySessionToken } from "./auth";

export async function isAdmin(): Promise<boolean> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  // Visitors without an admin cookie never need the session version.
  if (!token) return false;
  return verifySessionToken(token, process.env.SESSION_SECRET, await currentSessionVersion());
}
