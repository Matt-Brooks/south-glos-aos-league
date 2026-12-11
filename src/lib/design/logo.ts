/**
 * The league logo: the Prince of Wales Bridge (the Second Severn Crossing, which
 * lands in South Gloucestershire) inside a forged hexagon. Its fan of cable stays
 * is drawn as ember blades, with a beacon flame on the pylon and the Severn below.
 * Original artwork. One source for the header mark, the favicon, phone icons and
 * the link preview image, so they never drift apart.
 */

/** Ember Forge colours (see globals.css). Hex, because image routes can't read CSS variables. */
export const LOGO_COLOURS = {
  background: "#131114",
  raised: "#292529",
  ember: "#f47b2e",
  brass: "#e3bd6a",
  foreground: "#f6f0e7",
} as const;

const { raised, ember, brass, foreground } = LOGO_COLOURS;

const HEX = "M32 2 59 17.5v29L32 62 5 46.5v-29z";

/** The mark's shapes, on a 64 by 64 grid. Everything stays inside the hexagon, so no clip paths (and no ids to clash). */
export const LOGO_SHAPES = [
  `<path d="${HEX}" fill="${raised}"/>`,
  // Cable stays, fanning from the pylon to the deck.
  `<path d="M32 14 6 40M32 17.5 13 40M32 21 20 40M32 24.5 26.5 40M32 14l26 26M32 17.5 51 40M32 21l12 19M32 24.5 37.5 40" stroke="${ember}" stroke-width="1.8" stroke-linecap="round"/>`,
  // Pylon and deck.
  `<path d="M30.2 11h3.6l1.2 31h-6z" fill="${foreground}"/>`,
  `<path d="M5 40h54v3H5z" fill="${brass}"/>`,
  // The Severn.
  `<path d="M10 49q3.5-1.8 7 0t7 0 7 0 7 0 7 0 7 0" fill="none" stroke="${brass}" stroke-width="1.6"/>`,
  `<path d="M19 54q3.5-1.8 7 0t7 0 7 0" fill="none" stroke="${brass}" stroke-width="1.6" opacity=".55"/>`,
  // Beacon flame on the pylon.
  `<path transform="translate(27.5 1.2) scale(.3)" d="M16.6 7c.7 4.2 5.9 6.6 5.9 12.4A6.6 6.6 0 0 1 16 26a6.6 6.6 0 0 1-6.5-6.6c0-3.2 1.9-4.9 3.2-6.7.5 1.6 1.1 2.5 2.1 3 .5-3 .4-5.9 1.8-8.7z" fill="${ember}"/>`,
  `<path d="${HEX}" fill="none" stroke="${ember}" stroke-width="2.2" stroke-linejoin="round"/>`,
].join("");

/** The whole mark as a standalone SVG document (the favicon is this, byte for byte). */
export function logoSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${LOGO_SHAPES}</svg>\n`;
}

/** For `<img>` in image routes. */
export function logoDataUri(): string {
  return `data:image/svg+xml;base64,${Buffer.from(logoSvg()).toString("base64")}`;
}
