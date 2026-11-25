import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "admin_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const MIN_SECRET_LENGTH = 32;

const sha256 = (value: string) => createHash("sha256").update(value).digest();
const sign = (payload: string, secret: string) =>
  createHmac("sha256", secret).update(payload).digest("hex");

export function isUsableSecret(secret: string | undefined): secret is string {
  return !!secret && secret.length >= MIN_SECRET_LENGTH;
}

export function passwordMatches(
  input: string,
  expected: string | undefined,
): boolean {
  if (!expected) return false;
  return timingSafeEqual(sha256(input), sha256(expected));
}

/**
 * `expires.version.signature`. The version changes with the admin password
 * (see `sessionVersion`), so changing it signs out every other device.
 */
export function createSessionToken(secret: string, version: string, now = Date.now()): string {
  const expires = String(Math.floor(now / 1000) + SESSION_TTL_SECONDS);
  return `${expires}.${version}.${sign(`${expires}.${version}`, secret)}`;
}

export function verifySessionToken(
  token: string | undefined,
  secret: string | undefined,
  version: string,
  now = Date.now(),
): boolean {
  if (!token || !isUsableSecret(secret)) return false;
  const [expires, tokenVersion, signature, ...rest] = token.split(".");
  if (!expires || !tokenVersion || !signature || rest.length > 0 || !/^\d+$/.test(expires)) {
    return false;
  }
  if (!timingSafeEqual(sha256(signature), sha256(sign(`${expires}.${tokenVersion}`, secret)))) {
    return false;
  }
  return tokenVersion === version && Number(expires) > Math.floor(now / 1000);
}

/** A CSRF token bound to one session, so it dies with that session. */
export function createCsrfToken(sessionToken: string, secret: string): string {
  return sign(`csrf:${sessionToken}`, secret);
}

export function verifyCsrfToken(
  candidate: unknown,
  sessionToken: string | undefined,
  secret: string | undefined,
): boolean {
  if (typeof candidate !== "string" || !candidate) return false;
  if (!sessionToken || !isUsableSecret(secret)) return false;
  return timingSafeEqual(
    sha256(candidate),
    sha256(createCsrfToken(sessionToken, secret)),
  );
}

/** True only when the request's Origin header names this site's host. */
export function isSameOrigin(
  origin: string | null,
  host: string | null,
): boolean {
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
