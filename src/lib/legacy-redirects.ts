/** Top-level paths from v1, before the game became part of the URL. */
export const LEGACY_SECTIONS = [
  "armies",
  "factions",
  "games",
  "head-to-head",
  "insights",
  "lists",
  "needs-attention",
  "next-matchup",
  "plan-roller",
  "players",
  "season",
  "share",
  "stats",
] as const;

export interface RedirectRule {
  source: string;
  destination: string;
  permanent: boolean;
  has?: { type: "query" | "cookie"; key: string; value: string }[];
}

/**
 * Runs before routing, so no function is invoked. The root is temporary
 * because it depends on the cookie. A v1 link to something that only exists
 * in Spearhead lands on /aos/... and that page redirects it onwards.
 */
export function gameRedirects(): RedirectRule[] {
  const source = `/:section(${LEGACY_SECTIONS.join("|")})/:rest*`;
  return [
    {
      source: "/",
      has: [{ type: "cookie", key: "league_game", value: "spearhead" }],
      destination: "/spearhead",
      permanent: false,
    },
    { source: "/", destination: "/aos", permanent: false },
    {
      source,
      has: [{ type: "query", key: "mode", value: "spearhead" }],
      destination: "/spearhead/:section/:rest*",
      permanent: true,
    },
    { source, destination: "/aos/:section/:rest*", permanent: true },
  ];
}
