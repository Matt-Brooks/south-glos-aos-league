import { describe, expect, it } from "vitest";
import { RELEASES, unseenRelease, type Release } from "./whats-new";

const release = (id: string): Release => ({ id, title: id, items: [{ title: "A", text: "B" }] });

describe("unseenRelease", () => {
  const releases = [release("2026-12-09"), release("2026-11-01")];

  it("shows the newest release to someone who hasn't seen it", () => {
    expect(unseenRelease(undefined, releases)?.id).toBe("2026-12-09");
    expect(unseenRelease("2026-11-01", releases)?.id).toBe("2026-12-09");
  });

  it("never shows it again once seen", () => {
    expect(unseenRelease("2026-12-09", releases)).toBeNull();
    expect(unseenRelease("9999-12-31", releases)).toBeNull();
  });

  it("orders a second release the same day after the first", () => {
    expect(unseenRelease("2026-12-09", [release("2026-12-09-2"), ...releases])?.id).toBe("2026-12-09-2");
  });

  it("shows nothing when there are no releases", () => {
    expect(unseenRelease(undefined, [])).toBeNull();
  });
});

describe("release notes", () => {
  it("are newest first with unique, dated ids", () => {
    const ids = RELEASES.map((r) => r.id);
    for (const id of ids) expect(id).toMatch(/^\d{4}-\d{2}-\d{2}(-\d+)?$/);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort().reverse()).toEqual(ids);
  });

  it("each have something to say and only site-relative links", () => {
    for (const r of RELEASES) {
      expect(r.items.length).toBeGreaterThan(0);
      for (const item of r.items) {
        if (item.href) expect(item.href).toMatch(/^\/(?!\/)/);
      }
    }
  });

  it("use no ranking language", () => {
    const text = JSON.stringify(RELEASES).toLowerCase();
    for (const word of ["best", "top", "worst", "leader", "leaderboard"]) {
      expect(text).not.toMatch(new RegExp(`\\b${word}\\b`));
    }
  });
});
