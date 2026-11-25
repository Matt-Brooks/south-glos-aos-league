import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  SESSION_COOKIE,
  createCsrfToken,
  isSameOrigin,
  isUsableSecret,
  verifyCsrfToken,
  verifySessionToken,
} from "../auth";
import { currentSessionVersion } from "./session-version";

export const ADMIN_ACTOR = "admin";

async function sessionToken(): Promise<string | undefined> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return undefined;
  return verifySessionToken(token, process.env.SESSION_SECRET, await currentSessionVersion()) ? token : undefined;
}

/** The CSRF token for this session, or null when not signed in. */
export async function getCsrfToken(): Promise<string | null> {
  const token = await sessionToken();
  const secret = process.env.SESSION_SECRET;
  return token && isUsableSecret(secret) ? createCsrfToken(token, secret) : null;
}

/** For admin pages: sends anyone not signed in to the login form. */
export async function requireAdminPage(): Promise<string> {
  const csrf = await getCsrfToken();
  if (!csrf) redirect("/admin");
  return csrf;
}

export async function assertSameOrigin(): Promise<void> {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host");
  if (!isSameOrigin(list.get("origin"), host)) {
    throw new Error("Request origin not allowed");
  }
}

/** Every admin mutation calls this first. */
export async function requireAdminAction(csrf: unknown): Promise<void> {
  const token = await sessionToken();
  if (!token) redirect("/admin");
  await assertSameOrigin();
  if (!verifyCsrfToken(csrf, token, process.env.SESSION_SECRET)) {
    throw new Error("Invalid CSRF token");
  }
}

export async function clientIp(): Promise<string> {
  const list = await headers();
  const forwarded =
    list.get("x-vercel-forwarded-for") ??
    list.get("x-forwarded-for") ??
    list.get("x-real-ip");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}
