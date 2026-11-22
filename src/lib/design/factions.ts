/** Accent colours for every faction. Keep in step with the tokens in globals.css. */
export const FACTION_COLOURS: Record<string, string> = {
  "Blades of Khorne": "#f4655a",
  "Cities of Sigmar": "#74aee3",
  "Flesh-eater Courts": "#d09a86",
  "Gloomspite Gitz": "#cde04f",
  "Hedonites of Slaanesh": "#ec86d6",
  "Helsmiths of Hashut": "#ee8f3f",
  "Idoneth Deepkin": "#43cbcd",
  Ironjawz: "#f6c52f",
  "Kharadron Overlords": "#d8ae58",
  Kruleboyz: "#78c572",
  "Lumineth Realm-lords": "#bfd9f5",
  "Maggotkin of Nurgle": "#aabc60",
  Nighthaunt: "#6ce0c5",
  "Ogor Mawtribes": "#f2a67b",
  "Ossiarch Bonereapers": "#dcd4c2",
  Seraphon: "#52d48e",
  Skaven: "#93e353",
  "Slaves to Darkness": "#aea9dc",
  "Sons of Behemat": "#cea981",
  "Soulblight Gravelords": "#e86f97",
  "Stormcast Eternals": "#f4d56c",
  Sylvaneth: "#8acd93",
};

export const NO_FACTION_COLOUR = "#a39b93";

export const factionSlug = (faction: string) =>
  faction.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** The token for a faction, or the neutral one when none is recorded. */
export function factionColour(faction: string | null | undefined): string {
  if (!faction || !FACTION_COLOURS[faction]) return "var(--color-faction-none)";
  return `var(--color-faction-${factionSlug(faction)})`;
}

/** The raw colour, for places that can't read CSS variables such as recap images. */
export const factionHex = (faction: string | null | undefined): string =>
  (faction && FACTION_COLOURS[faction]) || NO_FACTION_COLOUR;

/** WCAG contrast ratio between two #rrggbb colours. */
export function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((start) => {
      const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}
