import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FACTIONS } from "../../import/normalise";
import { FACTION_COLOURS, NO_FACTION_COLOUR, contrastRatio, factionColour, factionSlug } from "./factions";

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
const token = (name: string) => {
  const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i"));
  if (!match) throw new Error(`No token ${name}`);
  return match[1];
};

const SURFACES = ["color-background", "color-surface", "color-raised"].map(token);

describe("faction colours", () => {
  it("covers every faction in the data", () => {
    expect(Object.keys(FACTION_COLOURS).sort()).toEqual(FACTIONS.map((f) => f.name).sort());
  });

  it("gives each faction its own colour", () => {
    expect(new Set(Object.values(FACTION_COLOURS)).size).toBe(FACTIONS.length);
  });

  it("matches the CSS tokens", () => {
    for (const [faction, colour] of Object.entries(FACTION_COLOURS)) {
      expect(token(`color-faction-${factionSlug(faction)}`), faction).toBe(colour);
    }
    expect(token("color-faction-none")).toBe(NO_FACTION_COLOUR);
  });

  it("is readable as text on every surface", () => {
    for (const [faction, colour] of [...Object.entries(FACTION_COLOURS), ["none", NO_FACTION_COLOUR]]) {
      for (const surface of SURFACES) {
        expect(contrastRatio(colour, surface), `${faction} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("falls back to a neutral token", () => {
    expect(factionColour(null)).toBe("var(--color-faction-none)");
    expect(factionColour("Not a faction")).toBe("var(--color-faction-none)");
    expect(factionColour("Sons of Behemat")).toBe("var(--color-faction-sons-of-behemat)");
  });
});

describe("theme contrast", () => {
  it.each(["color-foreground", "color-muted", "color-ember", "color-ember-soft", "color-brass", "color-steel", "color-win", "color-loss"])(
    "%s passes AA on every surface",
    (name) => {
      for (const surface of SURFACES) {
        expect(contrastRatio(token(name), surface)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it("keeps text readable on ember", () => {
    expect(contrastRatio(token("color-on-ember"), token("color-ember"))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([1, 2, 3, 4])("heat level %i has readable text", (level) => {
    expect(contrastRatio(token(`heat-${level}`), token(`heat-${level}-ink`))).toBeGreaterThanOrEqual(4.5);
  });

  it("has a single theme with no colour-scheme switching", () => {
    expect(css).not.toContain("prefers-color-scheme");
    expect(css).not.toContain("custom-variant dark");
    expect(css).not.toContain(".dark");
  });
});
