import { describe, expect, it } from "vitest";
import { OFFLINE_ERROR, reach } from "./reach";

describe("reach", () => {
  it("passes a result through unchanged", async () => {
    expect(await reach(async () => ({ ok: true as const, id: 3 }))).toEqual({ ok: true, id: 3 });
    expect(await reach(async () => ({ ok: false as const, error: "Wrong code", needsCode: true }))).toEqual({
      ok: false,
      error: "Wrong code",
      needsCode: true,
    });
  });

  it("turns a failed request into an offline result instead of throwing", async () => {
    const result = await reach<{ ok: true }>(() => Promise.reject(new TypeError("Failed to fetch")));
    expect(result).toEqual({ ok: false, error: OFFLINE_ERROR, offline: true });
  });
});
