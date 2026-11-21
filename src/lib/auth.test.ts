import { describe, expect, it } from "vitest";
import {
  SESSION_TTL_SECONDS,
  createSessionToken,
  passwordMatches,
  verifySessionToken,
} from "./auth";

const secret = "a".repeat(32);
const now = 1_800_000_000_000;

describe("admin sessions", () => {
  it("accepts a valid token", () => {
    expect(verifySessionToken(createSessionToken(secret, now), secret, now)).toBe(true);
  });

  it("rejects an expired token", () => {
    const later = now + (SESSION_TTL_SECONDS + 1) * 1000;
    expect(verifySessionToken(createSessionToken(secret, now), secret, later)).toBe(false);
  });

  it("rejects a tampered expiry", () => {
    const [expires, signature] = createSessionToken(secret, now).split(".");
    const forged = `${Number(expires) + 1000}.${signature}`;
    expect(verifySessionToken(forged, secret, now)).toBe(false);
  });

  it("rejects a token signed with another secret", () => {
    const token = createSessionToken("b".repeat(32), now);
    expect(verifySessionToken(token, secret, now)).toBe(false);
  });

  it("fails closed with a missing or short secret", () => {
    const token = createSessionToken(secret, now);
    expect(verifySessionToken(token, undefined, now)).toBe(false);
    expect(verifySessionToken(token, "short", now)).toBe(false);
    expect(verifySessionToken(undefined, secret, now)).toBe(false);
  });

  it("matches only the exact password and fails closed when unset", () => {
    expect(passwordMatches("right", "right")).toBe(true);
    expect(passwordMatches("wrong", "right")).toBe(false);
    expect(passwordMatches("", undefined)).toBe(false);
    expect(passwordMatches("", "")).toBe(false);
  });
});
