import { describe, expect, it, vi } from "vitest";
import { defaultRulesSource } from "./rules-source";

const releases = [
  { faction: "Sons of Behemat", battletomeRelease: "2026-09-26" },
  { faction: "Hedonites of Slaanesh", battletomeRelease: "2026-07-04" },
];

describe("defaultRulesSource", () => {
  it("is index the day before the release", () => {
    expect(defaultRulesSource("2026-09-25", "Sons of Behemat", releases)).toBe(
      "index",
    );
  });

  it("is battletome on the release date", () => {
    expect(defaultRulesSource("2026-09-26", "Sons of Behemat", releases)).toBe(
      "battletome",
    );
  });

  it("is battletome after the release", () => {
    expect(defaultRulesSource("2026-09-27", "Sons of Behemat", releases)).toBe(
      "battletome",
    );
  });

  it("resolves faction aliases", () => {
    expect(
      defaultRulesSource("2026-07-04", "Hedonites of Slannesh", releases),
    ).toBe("battletome");
  });

  it("returns null and warns for an unknown faction", () => {
    const warn = vi.fn();
    expect(defaultRulesSource("2026-01-01", "Made Up", releases, warn)).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Made Up"));
  });

  it("returns null and warns for a real faction with no release", () => {
    const warn = vi.fn();
    expect(defaultRulesSource("2026-01-01", "Seraphon", releases, warn)).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
  });

  it("logs to console.warn by default", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    defaultRulesSource("2026-01-01", "Made Up", releases);
    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
  });
});
