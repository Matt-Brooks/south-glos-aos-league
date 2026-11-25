import { describe, expect, it } from "vitest";
import {
  SESSION_TTL_SECONDS,
  createCsrfToken,
  createSessionToken,
  isSameOrigin,
  passwordMatches,
  verifyCsrfToken,
  verifySessionToken,
} from "./auth";

const secret = "a".repeat(32);
const now = 1_800_000_000_000;

describe("admin sessions", () => {
  it("accepts a valid token", () => {
    expect(verifySessionToken(createSessionToken(secret, "env", now), secret, "env", now)).toBe(true);
  });

  it("rejects an expired token", () => {
    const later = now + (SESSION_TTL_SECONDS + 1) * 1000;
    expect(verifySessionToken(createSessionToken(secret, "env", now), secret, "env", later)).toBe(false);
  });

  it("rejects a token from before the password changed", () => {
    const token = createSessionToken(secret, "env", now);
    expect(verifySessionToken(token, secret, "abc123", now)).toBe(false);
    expect(verifySessionToken(createSessionToken(secret, "abc123", now), secret, "abc123", now)).toBe(true);
  });

  it("rejects a tampered expiry or version", () => {
    const [expires, version, signature] = createSessionToken(secret, "env", now).split(".");
    expect(verifySessionToken(`${expires}.abc123.${signature}`, secret, "abc123", now)).toBe(false);
    const forged = `${Number(expires) + 1000}.${version}.${signature}`;
    expect(verifySessionToken(forged, secret, "env", now)).toBe(false);
  });

  it("rejects a token signed with another secret", () => {
    const token = createSessionToken("b".repeat(32), "env", now);
    expect(verifySessionToken(token, secret, "env", now)).toBe(false);
  });

  it("fails closed with a missing or short secret", () => {
    const token = createSessionToken(secret, "env", now);
    expect(verifySessionToken(token, undefined, "env", now)).toBe(false);
    expect(verifySessionToken(token, "short", "env", now)).toBe(false);
    expect(verifySessionToken(undefined, secret, "env", now)).toBe(false);
  });

  it("matches only the exact password and fails closed when unset", () => {
    expect(passwordMatches("right", "right")).toBe(true);
    expect(passwordMatches("wrong", "right")).toBe(false);
    expect(passwordMatches("", undefined)).toBe(false);
    expect(passwordMatches("", "")).toBe(false);
  });
});

describe("CSRF protection", () => {
  const session = createSessionToken(secret, "env", now);

  it("accepts the token for this session only", () => {
    const token = createCsrfToken(session, secret);
    expect(verifyCsrfToken(token, session, secret)).toBe(true);
    expect(verifyCsrfToken(token, createSessionToken(secret, "env", now + 1000), secret)).toBe(false);
  });

  it("rejects missing, malformed or wrongly signed tokens", () => {
    expect(verifyCsrfToken(undefined, session, secret)).toBe(false);
    expect(verifyCsrfToken("", session, secret)).toBe(false);
    expect(verifyCsrfToken(42, session, secret)).toBe(false);
    expect(verifyCsrfToken(createCsrfToken(session, "b".repeat(32)), session, secret)).toBe(false);
    expect(verifyCsrfToken(createCsrfToken(session, secret), undefined, secret)).toBe(false);
  });

  it("checks the request origin against the host", () => {
    expect(isSameOrigin("https://league.example", "league.example")).toBe(true);
    expect(isSameOrigin("https://evil.example", "league.example")).toBe(false);
    expect(isSameOrigin(null, "league.example")).toBe(false);
    expect(isSameOrigin("not a url", "league.example")).toBe(false);
  });
});
