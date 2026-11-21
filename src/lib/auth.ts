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

export function createSessionToken(secret: string, now = Date.now()): string {
  const expires = String(Math.floor(now / 1000) + SESSION_TTL_SECONDS);
  return `${expires}.${sign(expires, secret)}`;
}

export function verifySessionToken(
  token: string | undefined,
  secret: string | undefined,
  now = Date.now(),
): boolean {
  if (!token || !isUsableSecret(secret)) return false;
  const [expires, signature, ...rest] = token.split(".");
  if (!expires || !signature || rest.length > 0 || !/^\d+$/.test(expires)) {
    return false;
  }
  if (!timingSafeEqual(sha256(signature), sha256(sign(expires, secret)))) {
    return false;
  }
  return Number(expires) > Math.floor(now / 1000);
}
