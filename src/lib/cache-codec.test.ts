import { describe, expect, it } from "vitest";
import { decodeFromCache, encodeForCache } from "./cache-codec";

const roundTrip = <T>(value: T) => decodeFromCache<T>(encodeForCache(value));

describe("cache codec", () => {
  it("keeps plain data as it is", () => {
    const value = { a: 1, b: "two", c: [true, null], d: { e: 2.5 } };
    expect(roundTrip(value)).toEqual(value);
  });

  it("keeps Maps, Sets and Dates, including nested ones", () => {
    const value = {
      byId: new Map([
        [1, { names: new Set(["x", "y"]), at: new Date("2026-03-23T19:00:00Z") }],
        [2, { names: new Set<string>(), at: new Date("2026-11-25T00:00:00Z") }],
      ]),
      rows: [new Map([["k", [1, 2]]])],
    };
    const back = roundTrip(value);
    expect(back.byId).toBeInstanceOf(Map);
    expect(back.byId.get(1)?.names).toBeInstanceOf(Set);
    expect(back.byId.get(1)?.at).toBeInstanceOf(Date);
    expect(back).toEqual(value);
  });

  it("keeps undefined values in Maps and objects", () => {
    const back = roundTrip({ map: new Map([[1, undefined]]), field: undefined as string | undefined });
    expect(back.map.has(1)).toBe(true);
    expect(back.map.get(1)).toBeUndefined();
    expect(back.field).toBeUndefined();
  });

  it("handles a top-level null, Map and array", () => {
    expect(roundTrip(null)).toBeNull();
    expect(roundTrip(new Map([["a", 1]]))).toEqual(new Map([["a", 1]]));
    expect(roundTrip([1, 2, 3])).toEqual([1, 2, 3]);
  });
});
